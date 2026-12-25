import test from 'node:test';
import assert from 'node:assert/strict';
import { configuration, login } from '../src/start.js';
import { Lobby, Match, encode, decode } from '../src/live.js';
import { shuffle, simulate } from '../src/simulate.js';
import { suits, deck, matches } from '../src/cards.js';

const options={variantRecipe:'r-y-g-b-p'};
const names=['North','West','East'];
const setup=seat=>({mode:{type:'playing',ourPlayerIndex:seat},options,playerNames:names});
const cards=shuffle(91);
const identity=order=>({suitIndex:suits.indexOf(cards[order][0]),rank:Number(cards[order][1])});
const deal=cards.slice(0,15).map((_,order)=>({type:'draw',order,playerIndex:Math.floor(order/5),identity:identity(order)}));

test('configuration refuses missing owners, incomplete pairs and duplicate identities',()=>{
  const env={HANABI_OWNERS:'A, B',HANABI_USERNAME1:'Bird',HANABI_PASSWORD1:'demo'};
  assert.deepEqual(configuration(env)[0].owners,['A','B']);
  assert.throws(()=>configuration({...env,HANABI_OWNERS:''}));
  assert.throws(()=>configuration({...env,HANABI_PASSWORD2:'demo'}));
  assert.throws(()=>configuration({...env,HANABI_USERNAME2:'bird',HANABI_PASSWORD2:'demo'}));
});
test('authentication uses bot mode and excludes cookie attributes',async t=>{
  const original=[globalThis.fetch,globalThis.WebSocket];
  t.after(()=>{[globalThis.fetch,globalThis.WebSocket]=original;});
  globalThis.fetch=async (url,{body})=>{
    assert.equal(url,'https://hanab.live/login');
    assert.equal(body.get('client'),'bot');
    assert.equal(body.get('createAccount'),'false');
    assert.equal(body.get('password'),'x+y');
    return new Response(null,{headers:[['Set-Cookie','first=a; Secure'],['Set-Cookie','second=b; Path=/']]});
  };
  globalThis.WebSocket=class {
    constructor(url,{headers}) {
      assert.equal(String(url),'wss://hanab.live/ws?client=bot');
      assert.equal(headers.Cookie,'first=a; second=b');
    }
  };
  await login({username:'Bird',password:'x+y'});
});
test('owner-only PM invitations, password, no duplicate join, lobby exit',()=>{
  const frames=[];
  const lobby=new Lobby(f=>frames.push(f),['North']);
  const table={tableId:6,playerNames:['North'],settings:{options,maxPlayers:3},phase:{type:'pregame'},passwordProtected:true};
  lobby.receive({event:'welcome',data:{username:'East',tables:[table],playingAtTables:[]}});
  const pm=(text,username='North',type='private')=>lobby.receive({event:'chat',data:{
    kind:{type,recipient:'East',author:{type:'user',username}},text
  }});
  pm('/join','West');
  pm('/join','North','public');
  assert.equal(frames.length,0);
  pm('/join');
  assert.equal(frames.at(-1).request,'chatPm');
  pm('/join some key');
  assert.deepEqual(frames.at(-1).data,{tableId:6,password:'some key'});
  pm('/join some key');
  assert.equal(frames.filter(f=>f.request==='tableJoin').length,1);
  lobby.receive({event:'tableJoined',data:{tableId:6,stage:'pregame'}});
  pm('/leave');
  assert.equal(frames.at(-1).request,'tableLeave');
});
test('reattend, initial load, first turn, repeated snapshot and game end',()=>{
  const frames=[];
  const lobby=new Lobby(f=>frames.push(f),['West']);
  const send=(event,data)=>lobby.receive({event,data});
  send('welcome',{username:'North',tables:[],playingAtTables:[7]});
  send('tableJoined',{tableId:7,stage:'playing'});
  lobby.receive({reply:frames.at(-1).id,data:setup(0)});
  send('gameState',{tableId:7,events:deal});
  send('gameState',{tableId:7,events:deal});
  send('gameFinished',{tableId:7});
  assert.deepEqual(frames.map(f=>f.request),['tableReattend','gameInitLoad','gameStateLoad','gameLoaded','playerAction','gameLoaded']);
  assert.equal(lobby.match,undefined);
  for (const stages of [['justStarted'],['pregame','justStarted']]) {
    for (const stage of stages) send('tableJoined',{tableId:7,stage});
    assert.equal(frames.at(-1).request,'gameInitLoad');
    lobby.receive({reply:frames.at(-1).id,data:setup(0)});
    send('gameState',{tableId:7,events:deal});
    assert.equal(frames.at(-1).request,'playerAction');
    send('gameFinished',{tableId:7,view:{canPlayAgain:true}});
  }
  assert.equal(frames.filter(f=>f.request==='playerAction').length,3);
});
test('return to a shared replay, leave it or switch to a password-protected table',()=>{
  const frames=[];
  const lobby=new Lobby(f=>frames.push(f),['West']);
  const send=(event,data)=>lobby.receive({event,data});
  const pm=text=>send('chat',{kind:{type:'private',recipient:'North',author:{type:'user',username:'West'}},text});
  const replay={tableId:7,playerNames:names,owner:{username:'West'},phase:{type:'sharedReplay'}};
  send('welcome',{username:'North',tables:[replay],playingAtTables:[]});
  pm('/join');
  assert.equal(frames.at(-1).request,'tableReattend');
  lobby.receive({reply:frames.at(-1).id});
  send('tableJoined',{tableId:7,stage:'replay'});
  assert.equal(frames.length,1);
  pm('/leave');
  assert.equal(frames.at(-1).request,'tableUnattend');
  send('tableLeft',{tableId:7});
  send('tableJoined',{tableId:7,stage:'replay'});
  send('table',{tableId:8,settings:{options,maxPlayers:3},passwordProtected:true,phase:{type:'pregame'},playerNames:['West']});
  pm('/join key');
  assert.equal(frames.at(-1).request,'tableUnattend');
  send('tableLeft',{tableId:7});
  lobby.receive({reply:frames.at(-1).id});
  assert.equal(frames.at(-1).request,'tableJoin');
  assert.deepEqual(frames.at(-1).data,{tableId:8,password:'key'});
});
test('all perspectives agree on public actions and reconstruct private state from history',()=>{
  const matchesBySeat=names.map((_,i)=>new Match(setup(i),11));
  const history=deal.slice();
  const hands=names.map((_,i)=>deal.filter(e=>e.playerIndex===i).map(e=>e.order));
  const stacks=[0,0,0,0,0];
  let top=15;
  let batch=deal;
  for(let turn=0;turn<30;turn++){
    const p=turn%3;
    const actions=matchesBySeat.map(m=>m.update(batch,turn===0));
    const action=actions[p];
    assert.equal(actions.filter(Boolean).length,1);
    const replay=new Match(setup(p),11);
    assert.deepEqual(replay.update(history,true),action);
    assert.ok(replay.table.hands[p].every(c=>c.id===undefined));
    assert.equal(matchesBySeat[p].update(batch),undefined);
    batch=[];
    if(action.type==='clue'){
      const {clue,receiverIndex}=action;
      const key=clue.type==='rank'?String(clue.rank):suits[clue.color];
      const orders=hands[receiverIndex].filter(i=>matches(cards[i],key));
      assert.ok(orders.length);
      batch.push({...action,playerIndex:p,orders});
    }else{
      const {order}=action;
      const at=hands[p].indexOf(order);
      assert.notEqual(at,-1);
      hands[p].splice(at,1);
      const card=identity(order);
      let type=action.type;
      if(type==='play'){
        if(stacks[card.suitIndex]+1===card.rank) stacks[card.suitIndex]++;
        else type='misplay';
      }
      batch.push({type,playerIndex:p,order,identity:card});
      hands[p].push(top);
      batch.push({type:'draw',playerIndex:p,order:top,identity:identity(top++)});
    }
    batch.push({type:'turn',turn:turn+1,currentPlayerIndex:(p+1)%3});
    history.push(...batch);
  }
});
test('color zero, private draws, unsupported tables and terminal turns',()=>{
  assert.equal(encode({type:'clue',to:1,clue:'R'}).clue.color,0);
  assert.equal(decode(deal[0],0).id,undefined);
  assert.throws(()=>new Match({...setup(0),options:{variantRecipe:'custom'}},11));
  assert.equal(new Match(setup(0),11).update([...deal,{type:'turn',turn:1}],true),undefined);
});
test('all levels and table sizes finish legal games with a standard deck',()=>{
  assert.deepEqual(cards.toSorted(),deck().toSorted());
  for(let level=1;level<=11;level++) for(let n=2;n<=5;n++){
    const result=simulate(n,101+level,level);
    assert.ok(result.turns>0 && result.strikes<=3 && result.score>=0 && result.score<=25);
  }
  assert.deepEqual(simulate(3,90),simulate(3,90));
});
