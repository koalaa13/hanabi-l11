import test from 'node:test';
import assert from 'node:assert/strict';
import {ReactorTable,observe} from '../src/reactor-zero/table.js';
import {choose} from '../src/reactor-zero/choose.js';
import {reaction,decodeReaction} from '../src/reactor-zero/reactions.js';
import {simulate} from '../src/simulate.js';
import {configuration} from '../src/start.js';
import {Lobby,Match} from '../src/live.js';
import {matches,suits} from '../src/cards.js';

const rows=['P5 R4 P3 G2 R2','R1 Y3 B1 R5 P4','G1 Y2 B3 R4 P2'];
function view(me,deal=rows) {
  const t=new ReactorTable(deal.length,me);
  t.tokens=5;
  let order=0;
  for (const [p,row] of deal.entries())
    for (const id of row.split(' ').reverse()) observe(t,{type:'draw',p,id,order:order++});
  return t;
}
function clue(t,to,key,deal=rows) {
  const orders=t.hands[to].filter((c,i)=>matches(deal[to].split(' ')[i],key)).map(c=>c.order);
  return observe(t,{type:'clue',from:0,to,orders,clue:key});
}
test('RZ: stable color targets the first new touch, chop starts on the left',()=>{
  const t=view(1);
  assert.equal(t.chop(1).order,9);
  t.tokens=1;
  assert.equal(clue(t,1,'R'),'play');
  assert.equal(t.chop(1).order,8);
  assert.equal(t.hands[1][0].signal,'play');
  assert.equal(t.hands[1][3].signal,undefined);
  assert.ok(t.hands[1].every(c=>!c.id));
  assert.deepEqual(choose(t),{type:'play',order:9});
});
test('RZ: stable rank discards to the right and lock cancels the discard',()=>{
  const t=view(1);
  assert.equal(clue(t,1,'3'),'discard');
  assert.equal(t.hands[1][2].signal,'discard');
  assert.equal(clue(t,1,'4'),'lock');
  assert.ok(t.locked[1]);
  assert.equal(t.hands[1][2].signal,undefined);
  assert.equal(choose(t).type,'clue');
});
test('RZ: play reveal, no implicit Good Touch and impossible reclue stalls',()=>{
  const t=view(1);
  assert.equal(clue(t,1,'1'),'play reveal');
  assert.equal(t.hands[1][0].signal,'play');
  assert.equal(t.hands[1][2].signal,undefined);
  t.stacks.B=1;
  assert.equal(t.playable(t.hands[1][2]),false);
  assert.equal(clue(t,1,'5'),'discard');
  assert.equal(clue(t,1,'5'),'stall');
});
test('RZ: rank four with receiver slot one calls play three then play one',()=>{
  for (const me of [1,2]) {
    const t=view(me);
    assert.equal(clue(t,2,'4'),'reactive');
    if (me===1) assert.deepEqual(choose(t),{type:'play',order:7});
    observe(t,{type:'play',p:1,order:7,id:'B1'});
    observe(t,{type:'draw',p:1,order:15,id:'G4'});
    if (me===2) assert.deepEqual(choose(t),{type:'play',order:14});
  }
});
test('RZ: blue calls a discard then a play, modulo zero is slot five',()=>{
  const t=view(1);
  clue(t,2,'B');
  assert.deepEqual(choose(t),{type:'discard',order:7});
  const other=view(1);
  clue(other,2,'R');
  assert.deepEqual(choose(other),{type:'discard',order:5});
});
test('RZ: receiver rightmost discard locks without discarding',()=>{
  const t=view(2);
  clue(t,2,'R');
  observe(t,{type:'play',p:1,order:9,id:'R1'});
  assert.equal(t.locked[2],true);
  assert.equal(t.pending,undefined);
});
test('RZ: a one-away receiver forces a matching connector or hard retarget',()=>{
  const deal=[rows[0],rows[1],'B2 Y3 G4 R4 P5'];
  const t=view(1,deal);
  clue(t,2,'4',deal);
  assert.deepEqual(t.hands[1][2].guess,['B1']);
  const blocked=view(1,deal);
  blocked.hands[1][2].possible=['R5'];
  clue(blocked,2,'4',deal);
  assert.notEqual(blocked.pending?.order,7);
});
test('RZ: chain errors pause the receiver and a delay preserves the old signal',()=>{
  const t=view(2);
  clue(t,2,'4');
  observe(t,{type:'misplay',p:1,order:6,id:'R5'});
  assert.ok(t.pause);
  assert.equal(t.chain,undefined);
  const bob=view(1);
  clue(bob,2,'4');
  observe(bob,{type:'clue',from:1,to:2,clue:'3',orders:[12]});
  assert.equal(bob.chain,undefined);
  assert.equal(bob.hands[1][2].signal,'play');
});
test('RZ: four-player forced connector outranks the earlier unrelated play',()=>{
  const t=view(1,['P4 P3 R2 R3','R1 P5 Y4 Y3','G1 B1 G3 Y5','B2 P4 P2 R4']);
  const q=reaction(t,{from:0,to:3,clue:'B'});
  const a=decodeReaction(t,q);
  assert.deepEqual(a.later.map(x=>x.id),['B1','B2']);
  assert.equal(a.slot,1);
  assert.ok(a.play);
});
test('RZ: a shorter final hand still uses the original modulus',()=>{
  const t=view(2);
  t.hands[2].pop();
  clue(t,2,'3');
  observe(t,{type:'play',p:1,order:6,id:'R1'});
  assert.equal(t.pending.order,11);
});
test('RZ: settings are account-specific, owner-only and frozen during play',()=>{
  const env={HANABI_OWNERS:'North',HANABI_USERNAME1:'West',HANABI_PASSWORD1:'test',HANABI_MODE1:'rz'};
  assert.equal(configuration(env)[0].mode,'rz');
  assert.throws(()=>configuration({...env,HANABI_MODE1:'invalid'}));
  const messages=[];
  const l=new Lobby(x=>messages.push(x),['North']);
  l.name='West';
  const pm=(text,username='North')=>l.message({kind:{type:'private',recipient:l.name,author:{type:'user',username}},text});
  pm('/rz','Unknown');
  assert.equal(l.mode,'hgroup');
  pm('/rz');
  assert.match(messages.at(-1).data.text,/Reactor Zero/);
  l.started=true;
  pm('/hgroup');
  assert.equal(l.mode,'rz');
  l.active=1;
  l.receive({event:'gameFinished',data:{tableId:1}});
  pm('/hgroup');
  assert.equal(l.mode,'hgroup');
});
test('RZ: live replay reconstruction keeps private draws hidden and records signals',()=>{
  const m=new Match({mode:{type:'playing',ourPlayerIndex:1},options:{variantRecipe:'r-y-g-b-p'},playerNames:['A','B','C']},11,'rz');
  const events=rows.flatMap(row=>row.split(' ').reverse()).map((id,order)=>({
    type:'draw',playerIndex:Math.floor(order/5),order,identity:{suitIndex:suits.indexOf(id[0]),rank:+id[1]}
  }));
  events.push({type:'clue',playerIndex:0,receiverIndex:2,orders:[11],clue:{type:'rank',rank:4}},
    {type:'turn',turn:1,currentPlayerIndex:1});
  assert.deepEqual(m.update(events,true),{type:'play',order:7});
  assert.ok(m.notes.some(n=>n.order===7 && n.text.includes('RZ play')));
  assert.ok(m.table.hands[1].every(c=>!c.id));
  assert.equal(m.update(events,true),undefined);
});
test('RZ: deterministic redacted games complete with legal actions',()=>{
  for (let n=2;n<=5;n++) for (let i=0;i<6;i++) {
    const result=simulate(n,i,'rz');
    assert.ok(result.turns>0 && result.score<=25);
    if (!i) assert.deepEqual(result,simulate(n,i,'rz'));
  }
});

test('RZ: a positional discard in the final round targets the last remaining seat',()=>{
  const t=view(1);
  t.finalTurns=2;
  t.tokens=0;
  t.left=0;
  assert.equal(observe(t,{type:'discard',p:0,order:4,id:'P5'}),'positional');
  assert.equal(t.hands[1][0].signal,'play');
});
test('RZ: stable cues keep their shared interpretation across private hands',()=>{
  for (const me of [0,1]) {
    const t=view(me);
    assert.equal(clue(t,1,'3'),'discard');
    assert.equal(t.hands[1][2].signal,'discard');
    assert.equal(clue(t,1,'3'),'stall');
  }
});

test('RZ: two discards remain available for a threatened five or locked giver',()=>{
  const deal=[rows[0],'G5 R1 Y2 P2 B3','R3 G1 B2 P1 Y3'];
  const make=()=>{
    const t=view(0,deal);
    for (const s of suits) t.stacks[s]=3;
    return t;
  };
  const t=make();
  const save=choose(t);
  assert.equal(save.to,2);
  assert.equal(save.clue,'3');
  const bob=view(1,deal);
  Object.assign(bob.stacks,t.stacks);
  observe(bob,save);
  assert.deepEqual(choose(bob),{type:'discard',order:8});
  const locked=make();
  locked.lock(0);
  locked.lock(1);
  assert.deepEqual(choose(locked),save);
});
