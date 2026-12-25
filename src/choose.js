import { blind, chop, matches, oneOrder, protectedCard, rank, single, step } from './cards.js';
import { classify, route, readClue, bridge, delayedByGiver } from './clues.js';

function assess(t,e) {
  const {from,to,clue,orders} = e;
  const {kind,card,edge,fresh,touched} = classify(t,e);
  const hand = t.hands[to];
  const id = card.id;
  const next = (from+1)%t.n;
  const urgent = t.threat(to) && !t.loaded(to);
  const saving = urgent && edge === card;
  const danger = to === next ? 105 : 24;
  const bad = fresh.some((c,i) => t.dead(c.id) || fresh.slice(i+1).some(x => x.id === c.id) ||
    t.covered(c.id));
  const gain = fresh.length + touched.filter(c => c.possible.some(x => !matches(x,clue))).length;
  if (kind === 'fix') return touched.some(c => c.guess?.length && !c.guess.includes(c.id)) ? 95 : -5;
  if (kind.endsWith('-move')) {
    if (kind === 'tempo-move' && !t.ready(id)) return -40;
    if (kind === 'trash-move' && urgent) {
      // Count useful cards behind the oldest fresh touch. The urgent chop
      // itself is already priced in, and touching more trash adds no value.
      const extra = hand.slice(hand.indexOf(card)+1).filter(c =>
        c !== edge && !protectedCard(c) && !t.dead(c.id) && !t.covered(c.id) &&
        !t.hands.some(h => h.some(x => x !== c && x.id === c.id)));
      // Prefer a direct play unless the move also protects valuable cards.
      const value = extra.reduce((sum,c) => sum + (t.last(c.id) ? 6 : t.ready(c.id) ? 3 : 1),0);
      return danger-1+value;
    }
    return urgent && !fresh.includes(edge) ? danger+gain : -3;
  }
  if (!chop(hand.filter(c => !fresh.includes(c))) && !t.loaded(to) &&
      !t.ready(id) && !saving && !t.end) return -35;
  if (bad && t.end && t.ready(id) && !t.loaded(to) && t.seats(from).some(p =>
      p !== to && t.hands[p].some(c => c.id === id && c.marked) &&
      t.hands[p].filter(c => t.ready(c.id)).length > 1)) return 34;
  if (bad) return kind === 'save' ? -4 : -30;
  if (edge === card && rank(id) === 4 && clue === '4' && !t.ready(id) && t.tokens === 8) return -6;
  if (kind === 'five-stall') return 3+hand.indexOf(card)/10;
  if (kind === 'fill') return gain ? 1 : -3;
  if (kind === 'stall-save') return saving ? danger : 0;
  if (kind === 'save' || kind === 'critical') {
    // A receiver does not read an unplayable five as a color save.
    if (kind === 'critical' && !t.ready(id) && (rank(id) === 5 || !t.last(id))) return -22;
    if (clue === '2' && t.hands.some(h => h.some(c => c !== card && c.id === id && c !== chop(h)))) return -5;
    return saving ? danger+gain : (t.last(id) || rank(id) === 2 ? 16 : -2);
  }
  if (kind === 'tempo' && !t.ready(id)) return -5;
  const pending = delayedByGiver(t,from,orders);
  if (pending.get(id[0]) === id) return saving ? danger+gain : -5;
  // A rank clue cannot guarantee an immediate play if a delayed suit
  // remains plausible. Prefer a direct color clue in that case.
  if ([...pending.values()].some(x => matches(x,clue) && card.possible.includes(x))) {
    if (!t.ready(id)) return -25;
    return saving ? danger+gain : 16+gain;
  }
  if (t.ready(id)) {
    if (t.playable(card) && !fresh.length) return -2;
    const ones = clue === '1' ? fresh.length-1 : 0;
    return (saving ? danger : 29)+gain+ones*12+(to === next ? 2 : 0);
  }
  if (t.end || !fresh.length || t.dead(id)) return -20;
  const candidates = card.possible.filter(x => matches(x,clue) && t.ready(x));
  const chain = route(t,from,to,id,orders);
  if (chain.length) {
    if (chain.some(x => !x.card.id || x.card.task)) return -15;
    if (candidates.length && (chain[0].p === to || t.seats(from).indexOf(chain[0].p) > t.seats(from).indexOf(to))) return -20;
    if (chain[0].kind === 'layer' && t.level >= 11 && chain[0].p === next) return -20;
    return 36 + gain + Math.min(chain.length,3)*2;
  }
  const slot = blind(t.hands[next]);
  if (t.level >= 11 && slot && t.ready(slot.id) && !orders.includes(slot.order) &&
      !t.hands[next].some(c => c.task) && bridge(t,from,to,id,orders) &&
      (next !== to || (/^[1-5]$/.test(clue) && !candidates.length)) &&
      !t.hands[next].some(c => c.marked && c.possible.includes(id[0]+(t.stacks[id[0]]+1))) &&
      !t.hands.flat().some(c => c.id === id[0]+(t.stacks[id[0]]+1))) return 35+gain;
  return -25;
}

// Check how the other seats would read a candidate without looking at our hand.
// The giver cannot blind-play into their own clue. Unknown giver cards
// stay hidden in every projection. Card objects are isolated from the live table.
function preview(t,e) {
  let benefit = 0;
  for (const seat of t.seats(t.me)) {
    const view = Object.assign(Object.create(Object.getPrototypeOf(t)),t,{
      me:seat, waiting:[], hands:t.hands.map((h,p) => h.map(c => ({...c,id:p===seat ? undefined : c.id})))
    });
    const reading = readClue(view,e);
    if (seat === e.to && reading === 'delayed') {
      const focus = classify(t,e).card;
      const received = view.hands[seat].find(c => c.order === focus.order);
      if (!received.guess?.includes(focus.id)) return -150;
    }
    if (seat === e.to && !t.end) {
      const hand = view.hands[seat];
      const exposed = chop(hand);
      const actual = t.hands[seat].find(c => c.order === exposed?.order);
      const exposesLast = actual && actual !== chop(t.hands[seat]) && t.last(actual.id);
      if (exposesLast) {
        // With the last token a receiver who has a play may still have
        // to scream for the following player. Do not expose a critical
        // discard in that line when the giver can play instead.
        const after = (seat+1)%t.n;
        if (t.tokens === 1 && seat === (t.me+1)%t.n && t.n > 2 &&
            t.emergency(after) && t.hands[t.me].some(c => t.playable(c)) &&
            !hand.some(c => view.useless(c))) return -150;
      }
      if (exposesLast && !view.loaded(seat)) {
        // A delayed clue can uncover a last copy. Require a real play before
        // the receiver has to discard, including all unresolved focus suits.
        const chain = view.waiting[0];
        const link = chain?.path[0];
        const seats = t.seats(t.me);
        const connects = chain?.path.length === 1 && link.kind === 'prompt' &&
          seats.indexOf(link.p) < seats.indexOf(seat) && link.card.id === link.need &&
          t.ready(link.need) && chain.options.every(id => step(id,-1) === link.need);
        if (!connects) return -100;
      }
    }
    for (const [i,c] of view.hands[seat].entries()) {
      const original = t.hands[seat][i];
      const actual = original.id;
      const accepts = c.task?.need ? c.task.need === actual : c.guess?.includes(actual);
      if (c.task && !original.task && (!t.ready(actual) || (!accepts &&
          (t.level < 11 || seat !== (t.me+1)%t.n || c.task.kind !== 'finesse')))) return -200;
      if (c.trash && !original.trash && !t.dead(actual)) return -200;
      if (c.guess?.length && c.guess.every(id => t.ready(id)) && !t.ready(actual)) {
        const prompt = view.follow?.card === c && view.follow.prompts.length > 0 &&
          view.follow.delayed.includes(actual) && t.hands[view.follow.next].some(x =>
            x.order === view.follow.order && x.id === step(actual,-1) && t.ready(x.id));
        const delayed = seat === e.to && t.ready(step(actual,-1)) &&
          t.seats(t.me).slice(0,t.seats(t.me).indexOf(seat)).some(p => blind(t.hands[p])?.id === step(actual,-1));
        const bluff = seat === e.to && t.level >= 11 && view.follow?.card.order === c.order &&
          view.follow.delayed.includes(actual) && !view.follow.before.includes(blind(t.hands[(t.me+1)%t.n])?.id);
        if (!delayed && !bluff && !prompt) return -150;
      }
      if (c.task && !original.task) benefit+=3;
    }
  }
  return benefit;
}

export function clues(t) {
  if (!t.tokens) return [];
  const list = [];
  for (const to of t.seats(t.me)) {
    const hand = t.hands[to];
    for (const clue of new Set(hand.flatMap(c => [...c.id]))) {
      const orders = hand.filter(c => matches(c.id,clue)).map(c => c.order);
      const e = {type:'clue',from:t.me,to,clue,orders};
      list.push({e,score:assess(t,e)});
    }
  }
  list.sort((a,b) => b.score-a.score);
  let best = -Infinity;
  for (const item of list) {
    if (item.score+3*t.n < best) break;
    item.score += preview(t,item.e);
    best = Math.max(best,item.score);
  }
  return list.sort((a,b) => b.score-a.score);
}

export function choose(t) {
  const hand = t.hands[t.me];
  const [next,later] = t.seats(t.me);
  const play = c => ({type:'play',order:c.order});
  const discard = c => ({type:'discard',order:c.order});
  const edge = chop(hand);
  const safe = hand.findLast(c => t.useless(c));
  const plays = hand.filter(c => t.playable(c));
  const forced = plays.filter(c => c.task).sort((a,b) => a.task.since-b.task.since)[0];
  if (forced?.task.kind === 'certain' && t.tokens < 8) return discard(forced);
  if (forced) return play(forced);
  const ones = oneOrder(hand).filter(c => plays.includes(c));
  const best = clues(t)[0];
  // Do not strand the next locked seat by spending the final token.
  if (t.tokens === 1 && edge && !chop(t.hands[next]) && !t.loaded(next) && t.mustClue == null &&
      !plays.length && best?.e.to !== next && best?.score < 90) return discard(safe ?? edge);
  if (best && (t.mustClue === t.me || best.score >= 90)) return best.e;
  if (!t.end && t.level >= 4 && ones.length > 1) {
    for (let skip=1; skip<Math.min(t.n,ones.length); skip++) {
      const target = (t.me+skip)%t.n;
      if (t.threat(target) && !t.loaded(target)) return play(ones[skip]);
    }
  }
  if (t.level >= 7 && !t.tokens && !t.end && (plays.length || safe) &&
      (t.emergency(next) || (plays.length && later != null && !t.loaded(next) && t.emergency(later)))) {
    const give = plays.length ? safe ?? edge : edge;
    if (give) return discard(give);
  }
  if (t.tokens < 8 && t.level >= 3 && !t.end) {
    for (const c of hand.filter(c => c.marked)) {
      const id = single(t.beliefs(c));
      if (!id || t.dead(id) || t.last(id)) continue;
      const duplicates = t.seats(t.me).filter(p => t.hands[p].some(x => x.id === id));
      if (duplicates.length !== 1) continue;
      const other = t.hands[duplicates[0]];
      if (other.some(x => x.marked && x.id === id) ||
          (t.level >= 10 && blind(other)?.id === id && single(c.possible))) return discard(c);
    }
  }
  // Cash in an aging one before another speculative sequence can strand it.
  if (ones.length && ones[0].possible.some(id => t.dead(id))) return play(ones[0]);
  if (best?.score >= 40 && !t.end && (t.tokens > 1 || !plays.length)) return best.e;
  if (ones.length) return play(ones[0]);
  if (plays.length) return play(plays[0]);
  if (best?.score >= 10 && (!safe || t.tokens >= 2 || best.score >= 29)) return best.e;
  if (t.end && !t.tokens) {
    const allSeen = Object.keys(t.lost).filter(id => !t.dead(id)).every(id => t.hands.flat().some(c => c.id === id));
    if (allSeen) {
      for (const [i,c] of hand.entries()) {
        const targets = t.seats(t.me).map(p => t.hands[p][i]).filter(x => x && !protectedCard(x) && t.ready(x.id));
        if (!targets.length || protectedCard(c)) continue;
        if (t.strikes < 2 && (c === edge || targets.length > 1) && t.options(c).every(id => !t.ready(id))) return play(c);
        if (c !== edge) return discard(c);
      }
    }
  }
  if (safe && t.end && !safe.marked && edge && safe !== edge && t.useless(edge) && t.tokens < 8) return discard(edge);
  if (best && (t.tokens === 8 || t.pace <= 1 || (t.stall(t.me) && best.score > 0))) return best.e;
  if (t.end && !t.tokens && edge && safe && !safe.marked && !safe.moved && !safe.task &&
      safe !== edge && !t.beliefs(edge).some(id => t.last(id))) return discard(edge);
  if (safe || edge) return discard(safe ?? edge);
  const expendable = hand.findLast(c => !c.task && t.options(c).every(id => !t.last(id)));
  if (best) return best.e;
  const chance = c => {
    const ids = t.beliefs(c);
    return ids.filter(id => t.ready(id)).length/Math.max(1,ids.length);
  };
  const likely = hand.slice().sort((a,b) => chance(b)-chance(a))[0];
  return t.level >= 9 && chance(likely) >= 0.55 && t.strikes < 2 ? play(likely) : discard(expendable ?? hand.at(-1));
}
