import {matches,rank} from '../cards.js';
import {applyClue} from './table.js';
import {consume,decodeReaction} from './reactions.js';

const play=c=>({type:'play',order:c.order});
const discard=c=>({type:'discard',order:c.order});

// Use information available before the clue. The clue may itself reveal trash.
function knownDiscard(t,p,c) {
  return c.signal==='discard' || t.publicOptions(c).every(id=>t.dead(id)) || t.duplicate(p,c);
}

function preview(t,e) {
  const v=Object.assign(Object.create(Object.getPrototypeOf(t)),t,{
    hands:t.hands.map(h=>h.map(c=>({...c}))),locked:t.locked.slice(),
    stacks:{...t.stacks},lost:{...t.lost},chain:undefined,tokens:t.tokens-1
  });
  const kind=applyClue(v,e);
  const h=v.hands[e.to];
  const info=h.reduce((s,c,i)=>s+t.hands[e.to][i].possible.length-c.possible.length,0)/100;
  if (!v.chain) {
    const seen=new Set();
    let score=kind==='lock' ? 2 : -5;
    for (const [i,c] of h.entries()) {
      if (!c.signal || c.signal===t.hands[e.to][i].signal) continue;
      if (c.signal==='play') {
        if (!t.ready(c.id) || seen.has(c.id)) return -1000;
        seen.add(c.id);
        score+=18;
      } else {
        if (t.last(c.id)) return -1000;
        if (!knownDiscard(t,e.to,t.hands[e.to][i]))
          score+=t.dead(c.id) ? 10 : t.ready(c.id) ? -20 : 4;
      }
    }
    return score+info;
  }
  const q=v.chain;
  let score=0, plays=0, drops=0, sacrifice=false;
  for (const p of q.seats) {
    if (v.finalTurns!=null && q.index>=v.finalTurns-1) break;
    const action=decodeReaction(v,q);
    if (!action) return -1000;
    const c=v.hands[p][action.slot-1];
    if (action.lock) {
      score++;
      break;
    }
    if (action.play) {
      if (!v.ready(c.id) || c.signal==='discard') return -1000;
      plays++;
      score+=c.signal==='play' ? 7 : 18;
      v.stacks[c.id[0]]++;
      if (rank(c.id)===5) v.tokens=Math.min(8,v.tokens+1);
    } else {
      if (v.last(c.id) || v.tokens===8) return -1000;
      const dupe=v.hands.some(hand=>hand.some(x=>x!==c && x.id===c.id));
      drops++;
      sacrifice ||= !v.dead(c.id) && !dupe;
      if (!knownDiscard(t,p,t.hands[p][action.slot-1]))
        score+=v.dead(c.id) ? 10 : dupe ? 6 : v.ready(c.id) ? -15 : -4;
      v.lost[c.id]++;
      v.tokens++;
    }
    consume(q,action.slot,action.play);
  }
  // A single play should not buy a live discard without a visible spare.
  // Prefer an ordinary discard or a lock when the next chop is threatened.
  if (plays===1 && drops===1 && sacrifice) return Math.min(1,score)+info;
  // A discard-only chain spends a token and commits several turns.
  // Keep it available for saves and locks, below a new stable play.
  return plays ? score+info : Math.min(8,score)+info;
}

export function bestClue(t) {
  if (!t.tokens) return;
  let best;
  for (const to of t.seats(t.me)) {
    const hand=t.hands[to];
    for (const clue of new Set(hand.flatMap(c=>[...c.id]))) {
      const orders=hand.filter(c=>matches(c.id,clue)).map(c=>c.order);
      const e={type:'clue',from:t.me,to,orders,clue};
      const score=preview(t,e);
      if (!best || score>best.score) best={e,score};
    }
  }
  return best;
}

export function choose(t) {
  const hand=t.hands[t.me];
  const locked=t.locked[t.me] || t.pause;
  const active=hand.find(c=>c.order===t.pending?.order);
  if (active && t.pending.type==='play' && t.playable(active)) return play(active);
  if (active && t.pending.type==='discard' && t.tokens<8 &&
      !t.options(active).every(id=>t.last(id))) return discard(active);
  const known=hand.find(c=>t.playable(c));
  const safe=hand.find(c=>t.useless(c) || t.duplicate(t.me,c) || (!locked && c.signal==='discard'));
  const next=(t.me+1)%t.n;
  const edge=t.chop(next);
  const danger=edge && (t.ready(edge.id) || t.last(edge.id)) && !t.locked[next] &&
    !t.hands[next].some(c=>c.signal || t.publicOptions(c).every(id=>t.ready(id)) ||
      t.publicOptions(c).every(id=>t.dead(id)));
  if (known && (!danger || t.end || !t.tokens)) return play(known);
  const clue=bestClue(t);
  if (clue && clue.score>=0 && (danger || clue.score>=25 || t.tokens===8)) return clue.e;
  if (known) return play(known);
  if (clue && clue.score>=12 && (!safe || t.tokens>=2 || t.end)) return clue.e;
  if (safe && t.tokens<8) return discard(safe);
  // The last seat that can still act must be able to play the matching
  // slot. Only send an unambiguous position when no clue is available.
  if (t.n>=3 && t.end && !t.tokens && !locked && t.strikes<2) {
    const remaining=t.seats(t.me).slice(0,(t.finalTurns ?? t.n)-1);
    const last=t.hands[remaining.at(-1)];
    const slot=hand.findIndex((c,i)=>!c.signal && !c.marked && last?.[i] &&
      t.ready(last[i].id) && !last[i].signal && !t.options(c).some(id=>t.last(id)));
    if (slot>=0) return discard(hand[slot]);
  }
  const chop=t.chop(t.me);
  if (clue && (locked || !chop || t.tokens===8)) return clue.e;
  if (chop && !locked) return discard(chop);
  // No legal signal is available. Prefer risking a non-critical card.
  const risk=hand.find(c=>!t.options(c).some(id=>t.last(id))) ?? hand[0];
  return discard(risk);
}
