import test from 'node:test';
import assert from 'node:assert/strict';
import { Table, chop, focus, oneOrder } from '../src/cards.js';
import { route } from '../src/clues.js';
import { observe } from '../src/events.js';
import { choose } from '../src/choose.js';

// Hands are written newest first. A dash is a private card.
function position(rows,level=11) {
  const t = new Table(rows.length,rows.findIndex(h => h.includes('-')),level);
  let i=0;
  for (const [p,row] of rows.entries()) {
    for (const id of row.split(' ').reverse()) t.draw(p,i++,id);
  }
  t.tokens=4;
  t.early=false;
  return t;
}
function clue(t,from,to,clue,...slots) {
  return observe(t,{type:'clue',from,to,clue,orders:slots.map(i => t.hands[to][i].order)});
}
function act(t,p,i,id,type='play') {
  return observe(t,{type,p,order:t.hands[p][i].order,id});
}
function mark(c,...possible) {
  c.marked = true;
  c.possible = possible;
  return c;
}

test('L1: chop overrides the newest touch and misses give negative information',()=>{
  const t=position(['R3','- - -'],1);
  const [a,b,c]=t.hands[1];
  assert.equal(focus(t.hands[1],[a.order,c.order]).card,c);
  assert.equal(clue(t,0,1,'2',0,2),'save');
  assert.ok(!b.possible.includes('G2'));
  assert.equal(chop(t.hands[1]),b);
  assert.equal(c.id,undefined);
});
test('L1: prefer an eligible prompt over a blind slot',()=>{
  const t=position(['R5','- -','B2 G5'],1);
  mark(t.hands[1][1],'B1','P1');
  assert.equal(clue(t,0,2,'B',0),'prompt');
  assert.equal(choose(t).order,t.hands[1][1].order);
});
test('L2: two consecutive connections use distinct physical cards',()=>{
  const t=position(['-','R1 R3','R2 Y3','R3 G3'],2);
  assert.deepEqual(route(t,0,3,'R3',[t.hands[3][0].order]).map(x=>x.need),['R1','R2']);
});
test('L2: reverse and self finesses are legal after fundamentals',()=>{
  const t=position(['-','P3','R1'],2);
  assert.equal(route(t,0,1,'R2')[0].p,2);
  assert.equal(route(t,0,2,'R2')[0].p,2);
  t.level=1;
  assert.deepEqual(route(t,0,1,'R2'),[]);
});
test('L2: an early off-chop five can stall',()=>{
  const t=position(['G3','- -'],2);
  t.early=true;
  assert.equal(clue(t,0,1,'5',0),'five-stall');
});
test('L3: starting ones are oldest first, fresh ones precede them',()=>{
  const t=position(['P4','- - -'],3);
  clue(t,0,1,'1',0,1);
  const [a,b]=t.hands[1];
  assert.deepEqual(oneOrder(t.hands[1]),[b,a]);
  a.fresh=true;
  assert.equal(oneOrder(t.hands[1])[0],a);
});
test('L3: correction overrides an inference without losing hard clues',()=>{
  const t=position(['P4','- -'],3);
  const c=mark(t.hands[1][0],'Y2','B2');
  c.guess=['B2'];
  assert.equal(clue(t,0,1,'Y',0),'fix');
  assert.deepEqual(c.possible,['Y2']);
  assert.equal(t.playable(c),false);
});
test('L3: sarcastic discard transfers identity to an ambiguous clued card',()=>{
  const t=position(['Y1','- -'],3);
  mark(t.hands[0][0],'Y1');
  const c=mark(t.hands[1][1],'R1','Y1');
  assert.equal(act(t,0,0,'Y1','discard'),'sarcastic');
  assert.deepEqual(c.guess,['Y1']);
});
test('L4: trash moves everything older than the oldest fresh touch',()=>{
  const t=position(['P4','- - - -'],4);
  for (const s of 'RYGBP') t.stacks[s]=1;
  assert.equal(clue(t,0,1,'1',0,2),'trash-move');
  assert.ok(t.hands[1][3].moved);
  assert.ok(!t.hands[1][1].moved);
});
test('L4: a five next to chop protects it outside stalls',()=>{
  const t=position(['Y3','- - -'],4);
  assert.equal(clue(t,0,1,'5',1),'five-move');
  assert.ok(t.hands[1][2].moved);
});
test('L4: skipping two ones moves the chop two seats away',()=>{
  const t=position(['- - - -','P3','G5'],4);
  clue(t,2,0,'1',0,1,2);
  assert.equal(act(t,0,0,'R1'),'order-move');
  assert.ok(t.hands[2][0].moved);
});
test('L5: hidden and layered paths retain original orders',()=>{
  const t=position(['-','P1 R1','R2 G5'],5);
  const path=()=>route(t,0,2,'R2',[t.hands[2][0].order]);
  assert.deepEqual(path().map(x=>x.kind),['layer','finesse']);
  mark(t.hands[1][0],'R1','P1');
  assert.equal(path()[0].kind,'hidden');
});
test('L5: a pass transfers an ambiguous finesse to the later seat',()=>{
  const t=position(['P4','R1 G4','- -','R2 Y5'],5);
  clue(t,0,3,'R',0);
  act(t,1,1,'G4','discard');
  assert.equal(t.hands[2][0].task.need,'R1');
});
test('L5: a queued connection skips an already promised slot',()=>{
  const t=position(['-','R1 Y1','G5','R2 Y2'],5);
  t.hands[1][0].task={need:'R1'};
  assert.equal(route(t,0,3,'Y2')[0].card,t.hands[1][1]);
});
test('L6: a low-value tempo clue moves chop outside a stall',()=>{
  const t=position(['Y4','- - -'],6);
  t.stacks.R=1;
  mark(t.hands[1][0],'R2','R3');
  assert.equal(clue(t,0,1,'2',0),'tempo-move');
  assert.ok(t.hands[1][2].moved);
});
test('L7: scream, shout and generation differ in what they protect',()=>{
  for (const kind of ['scream','shout','generation']) {
    const t=position(['B1 P3','- -',kind==='generation'?'R5':'R3'],7);
    mark(t.hands[0][0],'B1');
    if (kind==='shout') mark(t.hands[0][1],'P3').trash=true;
    t.tokens=0;
    assert.equal(act(t,0,1,'P3','discard'),kind);
    assert.equal(t.mustClue,1);
    assert.equal(t.hands[1][1].moved,kind!=='generation');
    assert.equal(choose(t).type,'clue');
  }
});
test('L8: positional signals use matching slots and disable chop moves',()=>{
  for (const type of ['discard','misplay']) {
    const t=position(['G3 R2 P1','- - -'],8);
    t.left=0;
    t.tokens=0;
    assert.equal(act(t,0,1,'R2',type),'positional');
    assert.equal(t.hands[1][1].task.kind,'positional');
    t.move(1);
    assert.equal(t.hands[1][2].moved,false);
  }
});
test('L9: stall priorities include double discard, locked hand and eight clues',()=>{
  const t=position(['P3','- -'],9);
  t.danger='Y3';
  assert.equal(t.stall(1),2);
  for (const c of t.hands[1]) mark(c,'P2','P3');
  assert.equal(t.stall(1),3);
  t.tokens=8;
  t.turn=7;
  assert.equal(t.stall(1),4);
});
test('L10: gentleman plays now, baton waits for the preceding rank',()=>{
  for (const id of ['B1','B3']) {
    const t=position([id,'- -'],10);
    mark(t.hands[0][0],id);
    assert.equal(act(t,0,0,id,'discard'),id==='B1'?'gentleman':'baton');
    assert.equal(t.playable(t.hands[1][0]),id==='B1');
    assert.deepEqual(t.hands[1][0].guess,[id]);
  }
});
test('L11: bluff seat plays before saving the next chop',()=>{
  const t=position(['G4','- -','R2 P5']);
  clue(t,0,2,'R',0);
  assert.deepEqual(choose(t),{type:'play',order:t.hands[1][0].order});
});
test('L11: disconnect delays the red focus until the real red one plays',()=>{
  const t=position(['G4','B1 R1','- -']);
  clue(t,0,2,'R',0);
  act(t,1,0,'B1');
  const c=t.hands[2][0];
  assert.deepEqual(c.guess,['R2']);
  assert.equal(t.playable(c),false);
  act(t,1,0,'R1');
  assert.ok(t.playable(c));
});
test('L11: bluff is not available at level ten or through a prompt',()=>{
  const t=position(['-','B1 Y4','R2 P5'],10);
  assert.equal(clue(t,0,2,'R',0),'unresolved');
  const u=position(['-','B1 Y4','R2 P5']);
  assert.equal(clue(u,0,2,'R',0),'bluff');
  const v=position(['-','B1 R1','R2 P5']);
  mark(v.hands[1][1],'R1','Y1');
  assert.equal(clue(v,0,2,'R',0),'prompt');
});
test('L11: give a color bluff and resolve it consistently at all three seats',()=>{
  const giver=position(['- -','B1 Y4','R2 G4']);
  const bob=position(['P4 P3','- -','R2 G4']);
  const cathy=position(['P4 P3','B1 Y4','- -']);
  const e=choose(giver);
  assert.equal(e.type,'clue');
  assert.equal(e.to,2);
  for (const t of [giver,bob,cathy]) observe(t,e);
  assert.deepEqual(choose(bob),{type:'play',order:bob.hands[1][0].order});
  for (const t of [giver,bob,cathy]) act(t,1,0,'B1');
  assert.ok(!cathy.playable(cathy.hands[2][0]));
});
test('L11: a clued intermediate rank can bridge a bluff',()=>{
  const t=position(['G4','B2 Y4','R3 P5','- -']);
  for (const s of 'RYGBP') t.stacks[s]=1;
  mark(t.hands[2][0],'R3','Y3');
  clue(t,0,3,'R',0);
  act(t,1,0,'B2');
  assert.deepEqual(t.hands[3][0].guess,['R4']);
});
test('L11: no color self-bluff, no queued bluff',()=>{
  const t=position(['-','B1 R2 P4','G3']);
  assert.equal(clue(t,0,1,'R',1),'unresolved');
  const queued=position(['-','B1 Y4','R2 P4']);
  queued.hands[1][1].task={kind:'finesse',need:'P1'};
  assert.equal(clue(queued,0,2,'R',0),'unresolved');
});

test('L2: a revealed blue one resolves a rank self-finesse without assuming red first',()=>{
  const t=position(['Y4','- - - -'],2);
  clue(t,0,1,'2',1,2);
  const [first,focus,other]=t.hands[1];
  assert.ok(t.beliefs(first).includes('B1'));
  act(t,1,0,'B1');
  assert.deepEqual(t.beliefs(focus),['B2']);
  assert.ok(t.playable(focus));
  assert.ok(!t.playable(other));
  assert.equal(t.waiting.length,0);
});

test('L3: another suit starting does not erase a one, an explicit duplicate is trash',()=>{
  const t=position(['Y1','- -'],3);
  clue(t,0,1,'1',0);
  act(t,0,0,'Y1');
  const c=t.hands[1][0];
  assert.ok(t.playable(c));
  assert.ok(c.possible.includes('Y1'));
  assert.ok(!t.beliefs(c).includes('Y1'));
  clue(t,0,1,'Y',0);
  assert.equal(t.playable(c),false);
  assert.equal(t.useless(c),true);
});

test('L10: do not finesse an exhausted identity when bluffs are disabled',()=>{
  const t=position(['B2 B2','- -','B3 P5'],10);
  t.stacks.B=1;
  assert.equal(clue(t,0,2,'B',0),'unresolved');
  assert.equal(t.hands[1][0].task,undefined);
});

test('L7: do not interrupt a play to save either visible duplicate',()=>{
  for (const rows of [['- -','P3 P3','R4'],['- -','R4','P3 P3'],['- -','P3','P3']]) {
    const t=position(rows,7);
    t.tokens=0;
    t.stacks.P=2;
    const play=mark(t.hands[0][0],'B1');
    assert.deepEqual(choose(t),{type:'play',order:play.order});
  }
});

test('L7: a unique playable chop still warrants a scream with known trash',()=>{
  const t=position(['- -','P3','R4'],7);
  t.tokens=0;
  t.stacks.P=2;
  mark(t.hands[0][0],'P1').trash=true;
  assert.deepEqual(choose(t),{type:'discard',order:t.hands[0][1].order});
});

test('L1: a direct clue can override a Good Touch exclusion',()=>{
  const t=position(['-','R2','G4'],1);
  t.stacks.R=1;
  const card=mark(t.hands[0][0],'R2','Y2');
  clue(t,2,1,'2',0);
  assert.deepEqual(t.beliefs(card),['Y2']);
  clue(t,2,0,'R',0);
  assert.deepEqual(t.beliefs(card),['R2']);
});

test('L1: an unclued play does not exclude a duplicate from a saved card',()=>{
  const t=position(['-','R2','G4'],1);
  t.stacks.R=1;
  const card=mark(t.hands[0][0],'R2','Y2');
  act(t,1,0,'R2');
  assert.deepEqual(t.beliefs(card),['R2','Y2']);
});

test('a contradicted guess cannot make a possible last copy safe to discard',()=>{
  const t=position(['- -','G4','Y4']);
  const card=mark(t.hands[0][0],'B1','B2','B3');
  card.guess=['B2'];
  t.stacks.B=2;
  t.lost.B3=1;
  assert.equal(t.useless(card),false);
  card.excluded=new Set(['B2']);
  assert.deepEqual(t.beliefs(card),['B1','B3']);
  assert.equal(t.playable(card),false);
  assert.equal(t.useless(card),false);
});

test('a confirmed duplicate does not become the next rank after a blind play',()=>{
  const t=position(['G4','-','B2']);
  t.stacks.B=1;
  clue(t,0,1,'B',0);
  clue(t,2,1,'2',0);
  act(t,2,0,'B2');
  const card=t.hands[1][0];
  assert.deepEqual(t.beliefs(card),['B2']);
  assert.equal(t.useless(card),true);
});

test('a critical lower rank does not justify a color save on a five',()=>{
  const t=position(['-','P5']);
  t.lost.P3=1;
  const action=choose(t);
  assert.equal(action.type,'clue');
  assert.equal(action.clue,'5');
});

test('a five already playable on chop can still be clued by color',()=>{
  const t=position(['R4','-']);
  t.stacks.P=4;
  clue(t,0,1,'P',0);
  assert.deepEqual(t.beliefs(t.hands[1][0]),['P5']);
});

test('a different copy outside the original blind slot cannot confirm a connection',()=>{
  const t=position(['G4','-','B1 B1']);
  clue(t,0,1,'B',0);
  clue(t,1,0,'G',0);
  act(t,2,1,'B1');
  assert.notDeepEqual(t.beliefs(t.hands[1][0]),['B2']);
});

test('L4: a trash chop move can protect two distinct last copies',()=>{
  const t=position(['-','Y1 G5 P3','B4'],4);
  for (const s of 'RYGBP') t.stacks[s]=1;
  t.stacks.P=2;
  t.lost.P3=1;
  assert.equal(choose(t).clue,'1');
});

test('a held or ambiguous inference does not cover another player’s chop',()=>{
  const t=position(['-','B2','P4']);
  t.stacks.B=1;
  const c=mark(t.hands[0][0],'B2','B4');
  c.guess=['B2','B4'];
  assert.ok(t.threat(1));
  c.guess=['B2'];
  c.hold=true;
  assert.ok(t.threat(1));
});

test('playing a separately clued card in our hand does not imply a shared touch',()=>{
  const t=position(['R1','- -']);
  t.stacks.Y=3;
  const other=mark(t.hands[1][0],'Y4','G4');
  mark(t.hands[1][1],'Y4');
  act(t,1,1,'Y4');
  assert.deepEqual(t.beliefs(other),['Y4','G4']);
});

test('a later direct clue can confirm a duplicate from the same initial touch',()=>{
  const t=position(['P2','- -']);
  t.stacks.Y=3;
  clue(t,0,1,'4',0,1);
  act(t,1,1,'Y4');
  const other=t.hands[1][0];
  assert.ok(!t.beliefs(other).includes('Y4'));
  clue(t,0,1,'Y',0);
  assert.deepEqual(t.beliefs(other),['Y4']);
  assert.equal(t.useless(other),true);
});
