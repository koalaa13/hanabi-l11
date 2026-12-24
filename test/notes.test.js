import test from 'node:test';
import assert from 'node:assert/strict';
import {Table} from '../src/cards.js';
import {appendSection, Notebook} from '../src/notes.js';
import {Lobby} from '../src/live.js';

test('note sections replace same-turn entries and trim complete old sections',()=>{
  let text=appendSection('',2,'infer Y2');
  assert.equal(appendSection(text,3,'infer Y2'),text);
  assert.equal(appendSection(text,2,'hold'),'#2 hold');
  for(let i=3;i<=80;i++) text=appendSection(text,i,'update '+i);
  assert.ok(text.length<=300);
  assert.match(text,/^#\d+ update \d+( \| #\d+ update \d+)*$/);
  assert.ok(text.endsWith('#80 update 80'));
});

test('notes separate private deductions from guesses and preserve only the author history',()=>{
  const t=new Table(3,1);
  t.draw(1,4,'P4');
  const book=new Notebook();
  book.restore([{username:'Other',notes:['unrelated']},{username:'Bird',spectator:true,notes:['spectator']}],'Bird');
  assert.equal(book.saved.size,0);
  assert.deepEqual(book.collect(t),[]);
  const c=t.hands[1][0];
  c.possible=['R1','G1','B1'];
  c.guess=['B1'];
  c.task={kind:'prompt',need:'B1'};
  t.turn=4;
  const notes=book.collect(t,{type:'play',order:4});
  assert.deepEqual(notes,[{order:4,text:'#5 possible R1/G1/B1, infer B1, prompt, playable, PLAY'}]);
  assert.deepEqual(book.collect(t,{type:'play',order:4}),[]);
  const restored=new Notebook();
  restored.restore([{username:'Bird',notes:['','','','',notes[0].text]}],'Bird');
  t.turn++;
  c.task=c.guess=undefined;
  c.hold=true;
  assert.equal(restored.collect(t)[0].text,notes[0].text+' | #6 possible R1/G1/B1, hold');
});

test('live notes precede the play, use physical order and ignore duplicate frames',()=>{
  const sent=[];
  const lobby=new Lobby(frame=>sent.push(frame),['Alice']);
  const tableId=123;
  lobby.receive({event:'welcome',data:{username:'Bird',tables:[],playingAtTables:[]}});
  lobby.receive({event:'tableJoined',data:{tableId,stage:'playing'}});
  lobby.receive({reply:sent.at(-1).id,data:{mode:{type:'playing',ourPlayerIndex:1},
    playerNames:['Alice','Bird'],options:{variantRecipe:'r-y-g-b-p'}}});
  const deal=Array.from({length:10},(_,order)=>({type:'draw',playerIndex:Math.floor(order/5),
    order,identity:{suitIndex:order%5,rank:3}}));
  lobby.receive({event:'gameState',data:{tableId,events:deal,notes:[]}});
  const frame={event:'gameEvent',data:{tableId,events:[
    {type:'clue',playerIndex:0,receiverIndex:1,orders:[8],clue:{type:'rank',rank:1}},
    {type:'turn',turn:1,currentPlayerIndex:1}
  ]}};
  lobby.receive(frame);
  assert.equal(sent.at(-2).request,'note');
  assert.deepEqual(sent.at(-2).data,{tableId,order:8,text:'#2 possible R1/Y1/G1/B1/P1, playable, PLAY'});
  assert.equal(sent.at(-1).request,'playerAction');
  assert.deepEqual(sent.at(-1).data.action,{type:'play',order:8});
  const count=sent.length;
  lobby.receive(frame);
  assert.equal(sent.length,count);
});

test('the replay records the giver’s bluff on the focus, not the blind slot',()=>{
  const frames=[];
  const lobby=new Lobby(frame=>frames.push(frame),['Alice']);
  const tableId=22;
  const send=(event,data)=>lobby.receive({event,data});
  send('welcome',{username:'Bird',tables:[],playingAtTables:[]});
  send('tableJoined',{tableId,stage:'playing'});
  lobby.receive({reply:frames.at(-1).id,data:{mode:{type:'playing',ourPlayerIndex:0},
    playerNames:['Bird','Alice','Other'],options:{variantRecipe:'r-y-g-b-p'}}});
  const deal=['Y3','P3','G2','G3','R3','B4','B3','G5','Y4','B1','P4','G4','G4','R2','Y5'].map((id,order)=>({
    type:'draw',order,playerIndex:Math.floor(order/5),identity:{suitIndex:'RYGBP'.indexOf(id[0]),rank:Number(id[1])}
  }));
  send('gameState',{tableId,events:deal});
  send('gameEvent',{tableId,events:[
    {type:'clue',playerIndex:0,receiverIndex:2,orders:[13],clue:{type:'color',color:0}},
    {type:'turn',turn:1,currentPlayerIndex:1}
  ]});
  assert.deepEqual(frames.at(-1).data,{tableId,order:13,text:'#1 gave R: bluff'});
});
