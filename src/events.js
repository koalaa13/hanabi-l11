import { blind, chop, oneOrder, protectedCard, single } from './cards.js';
import { advance, readClue, retract } from './clues.js';

function transfer(t,e,old) {
  if (t.level < 3 || (!old.marked && old.task?.kind !== 'certain') || t.dead(e.id) || old.trash) return;
  const others = t.seats(e.p);
  const marked = others.flatMap(p => t.hands[p]).filter(c => c.marked && c.possible.includes(e.id));
  const exact = marked.find(c => c.id === e.id);
  const possible = marked.filter(c => !c.id);
  let target = exact ?? single(possible);
  let kind = 'sarcastic';
  if (!target && !marked.length && t.level >= 10 && (single(old.possible) === e.id || single(old.guess) === e.id)) {
    if (t.ready(e.id)) {
      for (const p of others) {
        const free = t.hands[p].filter(c => !protectedCard(c));
        const i = free.findIndex(c => c.id === e.id);
        if (i > 0 && free.slice(0,i).every(c => t.ready(c.id))) {
          for (const c of free.slice(0,i+1)) {
            c.guess = [c.id];
            c.task = {kind:'gentleman',need:c.id,since:t.turn};
          }
          return 'layered-gentleman';
        }
      }
    }
    const slots = others.map(p => blind(t.hands[p])).filter(Boolean);
    target = slots.find(c => c.id === e.id) ?? slots.find(c => !c.id && c.possible.includes(e.id));
    kind = t.ready(e.id) ? 'gentleman' : 'baton';
  }
  if (!target) return;
  target.guess = [e.id];
  target.hold = false;
  target.task = {kind,need:e.id,since:t.turn};
  return kind;
}

function positional(t,e,index,edge,old) {
  if (t.tokens > 0 || old.task || old.moved || t.useless(old) || (e.type === 'misplay' && old.marked) || !t.end || (e.type !== 'misplay' && (old === edge || old.marked || !edge))) return;
  const candidates = t.seats(e.p).map(p => t.hands[p][index]).filter(c =>
    c && !protectedCard(c) && (c.id ? t.ready(c.id) : t.options(c).some(id => t.ready(id))));
  const visible = candidates.filter(c => c.id);
  const count = e.type === 'misplay' && old !== edge ? 2 : 1;
  for (const c of (visible.length >= count ? visible : candidates).slice(-count)) {
    c.guess = c.possible.filter(id => t.ready(id));
    c.task = {kind:'positional',since:t.turn};
  }
  return 'positional';
}

function remove(t,e) {
  const hand = t.hands[e.p];
  const index = hand.findIndex(c => c.order === e.order);
  if (index < 0) throw Error('Card not in hand');
  const old = hand[index];
  const edge = chop(hand);
  const skipped = oneOrder(hand).indexOf(old);
  const playing = hand.some(c => t.playable(c));
  const trash = hand.some(c => t.useless(c));
  const wasTrash = t.useless(old);
  const layered = old.task?.kind === 'gentleman' && old.task.need !== e.id && e.type === 'play';
  hand.splice(index,1);
  let signal;
  if (layered) {
    const next = blind(hand);
    if (next && next.possible.includes(old.task.need)) {
      next.guess = [old.task.need];
      next.task = old.task;
    }
  }
  if (e.type === 'play') {
    if (!t.ready(e.id)) throw Error('Out-of-sequence play');
    t.stacks[e.id[0]]++;
    if (e.id[1] === '5') t.tokens = Math.min(8,t.tokens+1);
    if (t.level >= 4 && !t.end && skipped > 0 && skipped < t.n && !old.task) {
      t.move((e.p+skipped)%t.n);
      signal = 'order-move';
    }
  } else {
    t.lost[e.id]++;
    if (e.type === 'misplay') t.strikes++;
    else {
      if (!protectedCard(old)) t.early = false;
      signal = transfer(t,e,old);
      if (!signal && !t.end && t.level >= 7 && ((playing && wasTrash) ||
          (old === edge && t.tokens === 0 && (playing || trash)))) {
        const next = (e.p+1)%t.n;
        const later = (e.p+2)%t.n;
        const generate = t.n > 2 && !t.tokens && playing && t.emergency(later) && !t.emergency(next);
        if (!generate) t.move(next);
        t.mustClue = next;
        signal = generate ? 'generation' : wasTrash ? 'shout' : 'scream';
      }
    }
    signal ??= positional(t,e,index,edge,old);
    if (e.type === 'discard') t.tokens = Math.min(8,t.tokens+1);
    if (t.last(e.id)) t.danger = e.id;
  }
  // A blind play immediately after a clue can expose a delayed connection.
  if (t.follow?.next === e.p && t.follow.expires === t.turn) {
    const {card,order,before,delayed,prompts} = t.follow;
    if (e.type === 'misplay' && (order === e.order || prompts.includes(e.order))) retract(card);
    if (e.type === 'play' && order === e.order) {
      if (before.includes(e.id)) card.guess = delayed.filter(id => id[0] === e.id[0]);
      else if (t.level >= 11 && !prompts.length) card.guess = delayed;
    }
    t.follow = undefined;
  }
  advance(t,e);
  return signal ?? e.type;
}

// A separately clued card accounts for its identity even after it leaves
// the table. Keep this inference local and reversible on conflicting clues.
function goodTouch(t,p,ids,played) {
  if (!ids.length || (p === t.me && played?.firstTouch == null)) return;
  for (const c of t.hands[t.me]) {
    if (!c.marked || c.trash || c.hold || c.one || c.task) continue;
    // Our own play only informs cards first marked by that same clue.
    if (p === t.me && (c === played || c.firstTouch !== played.firstTouch)) continue;
    for (const id of ids) {
      if (!id || !c.possible.includes(id) || (id[1] === '1' && !c.criticalSave)) continue;
      c.excluded ??= new Set();
      c.excluded.add(id);
    }
  }
}

// Both transports feed exactly this stream. No event contains a hidden draw identity.
export function observe(t,e) {
  if (e.type === 'draw') {
    t.draw(e.p,e.order,e.id);
    if (!t.left) t.finalTurns = t.n;
    return;
  }
  t.mustClue = undefined;
  if (t.follow?.expires < t.turn) t.follow = undefined;
  let result;
  if (e.type === 'clue') {
    const fresh = t.hands[e.to].filter(c => !c.marked && e.orders.includes(c.order));
    result = readClue(t,e);
    if (!['fix','trash-move'].includes(result)) {
      if (e.to === t.me) {
        for (const c of fresh) c.firstTouch = t.turn;
      } else goodTouch(t,e.to,fresh.filter(c => c.id && !t.dead(c.id)).map(c => c.id));
    }
    t.tokens--;
  } else {
    const card = t.hands[e.p].find(c => c.order === e.order);
    if (e.type === 'play' && card?.marked && !card.trash) goodTouch(t,e.p,[e.id],card);
    result = remove(t,e);
  }
  if (e.type === 'clue' || e.type === 'play') t.danger = undefined;
  if (t.finalTurns != null) t.finalTurns--;
  t.turn++;
  return result;
}
