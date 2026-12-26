import game764 from './fixtures/2110764.json' with {type:'json'};
import game717 from './fixtures/2110717.json' with {type:'json'};
import {engine} from '../src/engine.js';
import game818 from './fixtures/2109818.json' with {type:'json'};
import game808 from './fixtures/2109808.json' with {type:'json'};
import game800 from './fixtures/2109800.json' with {type:'json'};
import {Notebook} from '../src/notes.js';
import game78 from './fixtures/2109278.json' with {type:'json'};
import test from 'node:test';
import assert from 'node:assert/strict';
import game72 from './fixtures/2109272.json' with {type:'json'};
import game from './fixtures/2109233.json' with {type:'json'};
import {chop, focus, suits} from '../src/cards.js';
import {decode, encode} from '../src/live.js';
import {observe} from '../src/events.js';
import {choose,clues} from '../src/choose.js';
import {classify,delayedByGiver} from '../src/clues.js';

// Replay recorded actions, not policy decisions. Later regressions must remain
// testable even when an earlier decision would now take us down another branch.
function before(turn, seat=(turn-1)%game.seats) {
  return replay(game,turn,seat);
}

function replay(game,turn,seat=(turn-1)%game.seats,mode='hgroup') {
  const {Table,observe}=engine(mode);
  const t = new Table(game.seats,seat);
  let cursor=0;
  const draw=p=>{
    const order=cursor++;
    observe(t,decode({type:'draw',order,playerIndex:p,identity:game.deck[order]},seat));
  };
  for(let p=0;p<t.n;p++) for(let j=0;j<(t.n<4?5:4);j++) draw(p);
  for(let i=0;i<turn-1;i++){
    const a=game.actions[i], playerIndex=i%t.n;
    if(a.type==='clue'){
      const orders=t.hands[a.receiverIndex].map(c=>c.order).filter(o=>{
        const id=game.deck[o];
        return a.clue.type==='rank'?id.rank===a.clue.rank:id.suitIndex===a.clue.color;
      });
      observe(t,decode({...a,playerIndex,orders},seat));
    }else{
      const identity=game.deck[a.order];
      const missed=a.type==='play' && t.stacks[suits[identity.suitIndex]]+1!==identity.rank;
      observe(t,decode({...a,playerIndex,identity,type:missed?'misplay':a.type},seat));
      if(cursor<game.deck.length && t.strikes<3) draw(playerIndex);
    }
  }
  assert.ok(t.hands[seat].every(c=>c.id===undefined));
  return t;
}

test('2109233 / 14–15: give the purple bluff and play the green two',()=>{
  for(const turn of [14,15]) assert.deepEqual(encode(choose(before(turn))),game.actions[turn-1]);
  const t=before(16);
  assert.deepEqual(t.hands[0].find(c=>c.order===17).guess,['P3']);
});

test('2109233 / 22–27: private elimination must not change the public chop move',()=>{
  for(const seat of [0,1,2]){
    const t=before(27,seat);
    const hand=t.hands[1];
    assert.equal(hand.find(c=>c.order===23).moved,true);
    assert.equal(focus(hand,[25,23,7]).card.order,25);
  }
});

test('2109233 / 27: indicate the red four without marking two unrelated fours',()=>{
  const t=before(27);
  assert.deepEqual(choose(t),{type:'clue',from:2,to:1,clue:'R',orders:[25]});
});

test('2109233 / 28: a single token with an unlocked next hand is not a scream',()=>{
  const t=before(28,1);
  assert.equal(t.tokens,1);
  assert.equal(chop(t.hands[1]).order,27);
  assert.equal(observe(t,{type:'discard',p:0,order:4,id:'R2'}),'discard');
  assert.equal(t.mustClue,undefined);
});

test('2109233 / 37: first explicit touch of a moved card is a play clue',()=>{
  const t=before(37,2);
  assert.equal(classify(t,{from:0,to:2,clue:'R',orders:[18]}).kind,'play');
});

test('2109233 / 38: play the leftmost eligible four, then the red five',()=>{
  const t=before(38);
  assert.deepEqual(choose(t),{type:'play',order:25});
  const receiver=before(38,2);
  observe(receiver,{type:'play',p:1,id:'R4',order:25});
  observe(receiver,{type:'draw',p:1,id:'P2',order:37});
  assert.deepEqual(choose(receiver),{type:'play',order:18});
});

test('2109233 / 39: after the recorded strike keep red but retract the play',()=>{
  const t=before(39);
  assert.equal(t.strikes,2);
  const focus=t.hands[2].find(c=>c.order===18);
  assert.deepEqual(focus.possible,['R2','R4','R5']);
  assert.ok(focus.marked && focus.moved);
  assert.equal(t.playable(focus),false);
  assert.notDeepEqual(choose(t),{type:'play',order:18});
  assert.equal(before(40,2).strikes,3);
});

test('2109233 / 27–29: the red prompt leaves a play instead of a blue five discard',()=>{
  const t=before(27,1);
  observe(t,choose(before(27)));
  observe(t,{type:'play',p:0,order:2,id:'R3'});
  observe(t,{type:'draw',p:0,order:30,id:'B1'});
  assert.deepEqual(choose(t),{type:'play',order:25});
  assert.equal(t.lost.B5,0);
});

test('2109272 / 4: self-finesse keeps plausible suits, then locks only the focused two',()=>{
  const t=replay(game72,4);
  const [first,,focus,other]=t.hands[0];
  assert.equal(first.order,4);
  // The intervening player has a visible green one in finesse position.
  assert.equal(t.hands[2][0].id,'G1');
  assert.deepEqual(t.beliefs(first),['R1','Y1','B1','P1']);
  assert.deepEqual(choose(t),{type:'play',order:4});
  observe(t,{type:'play',p:0,id:'R1',order:4});
  assert.deepEqual(t.beliefs(focus),['R2']);
  assert.ok(t.beliefs(other).length>1);
});
test('2109272 / 7: the original one remains playable without a second clue',()=>{
  const t=replay(game72,7);
  const recipient=replay(game72,7,1);
  assert.ok(recipient.playable(recipient.hands[1].find(c=>c.order===6)));
  assert.deepEqual(choose(t),{type:'play',order:2});
});
test('2109272 / 10–11: blind-play a known bluff when both blue twos are visible',()=>{
  const t=replay(game72,10);
  assert.deepEqual(encode(choose(t)),game72.actions[9]);
  const bob=replay(game72,11);
  const slot=bob.hands[1][0];
  assert.equal(slot.order,17);
  assert.ok(!bob.options(slot).includes('B2'));
  assert.equal(slot.task.kind,'bluff');
  assert.deepEqual(bob.beliefs(slot),['R2','Y1','G2','P1']);
  assert.deepEqual(choose(bob),{type:'play',order:17});
});
test('2109272 / 13: the focused red two survives the recorded missed bluff',()=>{
  const t=replay(game72,13);
  assert.deepEqual(t.beliefs(t.hands[0][2]),['R2']);
  assert.deepEqual(choose(t),{type:'play',order:2});
});

test('2109278 / 10: play the known blue two instead of bluffing its successor',()=>{
  const giver=replay(game78,10);
  assert.deepEqual(giver.beliefs(giver.hands[0][2]),['B2']);
  assert.deepEqual(choose(giver),{type:'play',order:3});
});

test('2109278 / 11: the known blue two already connects, no blind play',()=>{
  const bob=replay(game78,11);
  assert.equal(bob.hands[1][0].task,undefined);
  assert.notDeepEqual(choose(bob),{type:'play',order:9});
  const receiver=replay(game78,11,2);
  const blue=receiver.hands[2].find(c=>c.order===13);
  assert.deepEqual(receiver.beliefs(blue),['B3']);
  assert.equal(receiver.playable(blue),false);
  observe(receiver,{type:'play',p:1,order:9,id:'G2'});
  assert.deepEqual(receiver.beliefs(blue),['B4']);
});

test('2109278 / 16–17: a known blue two and three allow a delayed blue four',()=>{
  const giver=replay(game78,16);
  assert.deepEqual(choose(giver),{type:'play',order:3});
  const t=replay(game78,17);
  const focus=t.hands[1].find(c=>c.order===5);
  assert.deepEqual(t.beliefs(focus),['Y4','B4']);
  assert.equal(t.playable(focus),false);
  assert.equal(t.tokens,0);
});

test('2109278 / 16: a visible unmarked three cannot extend the projected stack',()=>{
  const t=replay(game78,16,1);
  const three=t.hands[2].find(c=>c.order===13);
  assert.equal(delayedByGiver(t,0,[20,5]).get('B'),'B4');
  three.marked=false;
  assert.equal(delayedByGiver(t,0,[20,5]).get('B'),'B3');
});

test('2109800 / 23: discard known trash when both purple threes are visible',()=>{
  const t=replay(game800,23);
  assert.equal(t.emergency(2),false);
  assert.ok(t.threat(0));
  const action=choose(t);
  assert.deepEqual(action,{type:'discard',order:18});
  for (const seat of [0,1,2]) {
    const view=replay(game800,23,seat);
    assert.equal(observe(view,{...action,p:1,id:'G1'}),'discard');
    assert.equal(view.mustClue,undefined);
    assert.equal(chop(view.hands[2]).order,12);
  }
});

test('2109800 / 28: remember the played purple and blue twos, then exclude red',()=>{
  const before=replay(game800,27,0);
  assert.deepEqual(before.beliefs(before.hands[0].at(-1)),['R2','Y2']);
  const t=replay(game800,28);
  const two=t.hands[0].at(-1);
  assert.deepEqual(t.options(two),['R2','Y2','B2','P2']);
  assert.deepEqual(t.beliefs(two),['Y2']);
  assert.deepEqual(choose(t),{type:'play',order:1});
  const notes=new Notebook().collect(t,choose(t));
  assert.match(notes.find(n=>n.order===1).text,/infer Y2, playable, PLAY/);
});

test('2109808 / 38: the original blind slot connects blue three across a clue',()=>{
  const t=replay(game808,38);
  const focus=t.hands[1].find(c=>c.order===32);
  assert.deepEqual(t.beliefs(focus),['B3']);
  assert.equal(t.useless(focus),false);
  assert.deepEqual(choose(t),{type:'play',order:32});
});

test('2109808 / 45: resolve the purple save after the separate one and two',()=>{
  const prior=replay(game808,27,2);
  assert.deepEqual(prior.beliefs(prior.hands[2].at(-1)),['P1','P3']);
  const t=replay(game808,45);
  assert.deepEqual(t.beliefs(t.hands[2].at(-1)),['P3']);
  assert.deepEqual(choose(t),{type:'play',order:20});
});

test('2109818 / 14: the inferred blue two covers the next chop',()=>{
  const t=replay(game818,14);
  assert.deepEqual(t.beliefs(t.hands[1][2]),['B2']);
  assert.equal(t.threat(2),false);
  assert.ok(clues(t).filter(x=>x.e.orders.includes(11)).every(x=>x.score<0));
  const action=choose(t);
  assert.equal(action.type,'play');
  assert.ok([9,15].includes(action.order));
});

test('2109818 / 38: prefer playing purple three to moving a duplicate red four',()=>{
  const t=replay(game818,38);
  const action=choose(t);
  assert.equal(action.type,'clue');
  assert.deepEqual(action.orders,[28]);
  const receiver=replay(game818,38,2);
  observe(receiver,action);
  assert.deepEqual(choose(receiver),{type:'play',order:28});
});

test('2109818 / 51: the yellow four played on turn 12 resolves the other four',()=>{
  const t=replay(game818,51);
  const four=t.hands[2].find(c=>c.order===13);
  assert.deepEqual(t.options(four),['R4','Y4','G4']);
  assert.deepEqual(t.beliefs(four),['R4','G4']);
  assert.deepEqual(choose(t),{type:'play',order:13});
});

test('RZ 2110717 / 11: the locked giver still has a legal clue',()=>{
  const t=replay(game717,11,1,'rz');
  assert.ok(t.locked[1]);
  assert.equal(engine('rz').choose(t).type,'clue');
});

test('RZ 2110717 / 30: use the last token to play yellow one',()=>{
  const rz=engine('rz');
  const giver=replay(game717,30,2,'rz');
  const clue=rz.choose(giver);
  assert.equal(clue.type,'clue');
  assert.equal(clue.to,0);
  const next=replay(game717,30,0,'rz');
  rz.observe(next,clue);
  assert.deepEqual(rz.choose(next),{type:'play',order:31});
});

test('RZ 2110717 / 36 and 39: discard from the left instead of buying two discards',()=>{
  for (const turn of [36,39]) {
    const t=replay(game717,turn,2,'rz');
    assert.equal(t.chop(2).id,undefined);
    assert.deepEqual(engine('rz').choose(t),{type:'discard',order:29});
  }
});

test('RZ 2110764 / 10: discard normally instead of sacrificing purple four for red one',()=>{
  const t=replay(game764,10,0,'rz');
  assert.deepEqual(engine('rz').choose(t),{type:'discard',order:4});
});

test('RZ 2110764 / 13 and 16: keep reactions with duplicate blue three or dead yellow three',()=>{
  for (const turn of [13,16]) {
    const t=replay(game764,turn,0,'rz');
    assert.deepEqual(encode(engine('rz').choose(t)),game764.actions[turn-1]);
  }
});

test('RZ 2110764 / 19: lock both fives without sacrificing red three',()=>{
  const rz=engine('rz');
  const clue=rz.choose(replay(game764,19,0,'rz'));
  assert.deepEqual(clue,{type:'clue',from:0,to:1,clue:'5',orders:[25,7]});
  const next=replay(game764,19,1,'rz');
  rz.observe(next,clue);
  assert.ok(next.locked[1]);
  assert.ok(!next.hands[1].some(c=>c.signal==='discard'));
});
