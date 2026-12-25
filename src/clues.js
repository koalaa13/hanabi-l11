import { blind, chop, focus, matches, protectedCard, rank, single, step } from './cards.js';

// A bluff can skip one missing rank. Higher ranks in the gap must
// already be accounted for by prompts, never by another blind play.
export function bridge(t,from,to,id,excluded) {
  const start = t.stacks[id[0]]+2;
  if (rank(id)<start) return;
  const path = [];
  for (let r=start;r<rank(id);r++) {
    const need = id[0]+r;
    const candidates = t.seats(from).flatMap(p => t.hands[p]
      .filter(c => c.marked && !excluded.includes(c.order) && !c.trash &&
        !path.some(x => x.card === c) && (c.id ? c.id === need : c.possible.includes(need)))
      .map(card => ({p,card,need,kind:'prompt'})));
    const exact = candidates.find(x => x.card.id === need);
    if (!exact && candidates.length !== 1) return;
    path.push(exact ?? candidates[0]);
  }
  return path;
}

// The giver cannot react to their own clue, but their already identified
// play still advances the expected stack. Count only an unbroken run of
// marked, identified cards. A visible unmarked card cannot promise a play.
export function delayedByGiver(t,from,orders) {
  const known = new Map();
  for (const [p,hand] of t.hands.entries()) {
    for (const c of hand) {
      if (!c.marked || c.trash || c.hold || orders.includes(c.order)) continue;
      const id = single(c.possible) ?? single(c.guess ?? []);
      if (!id || (c.id && c.id !== id)) continue;
      if (!known.has(id) || p === from) known.set(id,p);
    }
  }
  const result = new Map();
  for (const [suit,top] of Object.entries(t.stacks)) {
    let n=top+1;
    let giver=false;
    while (known.has(suit+n)) {
      if (known.get(suit+n) === from) giver=true;
      n++;
    }
    if (giver && n <= 5) result.set(suit,suit+n);
  }
  return result;
}

function promise(card, choices) {
  const prior = choices.filter(id => card.guess?.includes(id));
  card.guess = prior.length ? prior : choices;
  card.hold = false;
}

// Search in turn order, preserving the original card orders across later draws.
// A visible match wins over a speculative blind play.
export function route(t, from, to, target, exclude = []) {
  const seats = t.seats(from);
  const path = [];
  const used = new Set(exclude);
  const enrolled = t.waiting.flatMap(w => w.path.map(x => x.card.order));
  if (t.level >= 5) for (const order of enrolled) used.add(order);
  const depth = rank(target)-t.stacks[target[0]]-1;
  if (depth <= 0 || (t.level < 2 && depth > 1)) return [];
  for (let i=depth; i>0; i--) {
    const need = step(target,-i);
    const candidates = [];
    for (const p of seats) {
      if (t.level < 2 && seats.indexOf(p) >= seats.indexOf(to)) continue;
      const available = t.hands[p].filter(c => !used.has(c.order));
      const prompt = available.find(c => c.marked && !c.trash && c.possible.includes(need) &&
        (!c.guess?.length || c.guess.includes(need)));
      const free = available.filter(c => !protectedCard(c));
      const first = prompt ?? free[0];
      if (!first || !first.possible.includes(need)) continue;
      // Public clue constraints can still allow a card whose copies we see.
      // Never build a hidden connector out of an exhausted identity.
      if (!first.id && !t.options(first).includes(need)) continue;
      if (first.id === need || (!first.id && (t.level >= 2 || !path.some(x => !x.card.id)))) {
        candidates.push([{p, card:first, need, kind:prompt ? 'prompt' : 'finesse'}]);
      }
      if (t.level >= 5 && first.id && first.id !== need && t.ready(first.id)) {
        const sequence = prompt ? [prompt,...free] : free;
        const at = sequence.findIndex(c => c.id === need);
        if (at > 0 && sequence.slice(0,at).every(c => t.ready(c.id))) {
          candidates.push(sequence.slice(0,at+1).map((card,k) => ({
            p, card, need:card.id, kind:k === at ? 'finesse' : prompt ? 'hidden' : 'layer'
          })));
        }
      }
    }
    const cost = a => (a[0].card.id ? 0 : 10) + (a[0].kind === 'prompt' ? 0 : 1) + a.length;
    const best = candidates.sort((a,b) => cost(a)-cost(b))[0];
    if (!best) return [];
    path.push(...best);
    for (const x of best) used.add(x.card.order);
  }
  return path;
}

export function classify(t, e) {
  const {from,to,clue,orders} = e;
  const hand = t.hands[to];
  const f = focus(hand,orders);
  const {edge,fresh,touched,card} = f;
  const remaining = c => c.possible.filter(id => matches(id,clue));
  const result = (kind, main=card) => ({...f,card:main,kind});
  const stall = t.stall(from);
  if (t.level >= 3 && touched.some(c => c.marked && (
    (c.guess?.length && !c.guess.some(id => matches(id,clue))) ||
    (!t.useless(c) && remaining(c).every(id => t.dead(id)))))) return result('fix');
  if (t.level >= 4 && !t.end && fresh.length && fresh.every(c => remaining(c).every(id => t.dead(id))))
    return result('trash-move',fresh.at(-1));
  if (card === edge && (clue === '2' || clue === '5')) return result('save');
  if (t.level >= 2 && clue === '5' && fresh.length && !remaining(card).every(id => t.ready(id))) {
    if (t.level >= 4 && !t.end && !stall && hand.filter(c => !protectedCard(c)).at(-2) === fresh.at(-1))
      return result('five-move',fresh.at(-1));
    if (stall) return result('five-stall');
  }
  // A moved card has priority like a marked card for focus, but its
  // first explicit touch still adds new information. Tempo is public:
  // the recipient may have eliminated more identities by seeing our hand.
  if (t.level >= 6 && touched.every(c => c.marked)) {
    const tempo = touched.filter(c => remaining(c).some(id => t.ready(id)) &&
      !(c.guess?.length ? c.guess : c.possible).every(id => t.ready(id)));
    if (tempo.length === 1 && !stall && !t.end && !card.moved) return result('tempo-move',tempo[0]);
    if (tempo.length || touched.some(c => t.playable(c))) return result('tempo',tempo[0] ?? card);
    if (!touched.some(c => c.moved)) return result('fill');
  }
  if (t.tokens === 8 && card === edge && clue === '4' && !remaining(card).some(id => t.ready(id))) return result('stall-save');
  const choices = remaining(card).filter(id => !t.dead(id));
  if (card === edge && choices.some(id => t.last(id) && !t.ready(id) && rank(id) !== 5))
    return result('critical');
  if (t.level >= 9 && ((stall === 3 && edge === card) || (stall === 4 && card !== hand[0])) &&
      !choices.some(id => t.ready(id))) return result('stall-save');
  return result('play');
}

export function readClue(t,e) {
  const {from,to,clue,orders} = e;
  const hand = t.hands[to];
  const {kind,card,edge,touched,fresh} = classify(t,e);
  for (const c of hand) {
    const hit = touched.includes(c);
    c.possible = c.possible.filter(id => matches(id,clue) === hit);
    if (c.guess) c.guess = c.guess.filter(id => c.possible.includes(id));
    if (!hit) continue;
    c.marked = true;
    if (kind === 'fix') {
      c.hold = true;
      c.guess = undefined;
      c.task = undefined;
    }
    if (clue === '1' && t.level >= 3 && kind !== 'fix') {
      c.one = true;
      c.chopFocus ||= c === edge;
      promise(c,c.possible.filter(id => t.ready(id)));
    }
  }
  if (kind === 'trash-move') {
    for (const c of hand.slice(hand.indexOf(card)+1)) if (!protectedCard(c)) c.moved = true;
    for (const c of fresh) c.trash = true;
  }
  if (kind === 'five-move' || kind === 'tempo-move') t.move(to);
  if (kind === 'save' || kind === 'critical' || kind === 'stall-save') {
    // A five is saved by rank. A color on chop can still be a direct
    // play (including a playable five) or a last copy of a lower rank.
    card.criticalSave = kind === 'critical';
    const save = card.possible.filter(id => !t.dead(id) && (!card.criticalSave ||
      t.ready(id) || (rank(id) !== 5 && t.last(id))));
    promise(card,save);
  }
  if (!['play','tempo','tempo-move'].includes(kind)) return kind;
  const possible = t.options(card).filter(id => !t.dead(id));
  const delayedPlays = delayedByGiver(t,from,orders);
  const projected = possible.filter(id => delayedPlays.get(id[0]) === id);
  if (card.id && projected.includes(card.id)) {
    promise(card,[card.id]);
    return 'delayed';
  }
  if (!card.id && projected.length) {
    // Retain both immediate and delayed readings of the same rank clue.
    const choices = possible.filter(id => projected.includes(id) ||
      (t.ready(id) && !delayedPlays.has(id[0])));
    promise(card,choices);
    const next = (from+1)%t.n;
    const slot = blind(t.hands[next]);
    if (t.level >= 11 && next !== to && slot && t.ready(slot.id) &&
        choices.length === 1 && clue === choices[0][0] && rank(choices[0]) < 5) {
      // If someone nevertheless blind-plays off suit, the bluff target
      // would be one above the delayed play, not one above the real stack.
      const higher = step(choices[0],1);
      if (possible.includes(higher)) t.follow = {
        card,order:slot.order,before:choices,delayed:[higher],prompts:[],expires:t.turn+1,next
      };
    }
    return 'delayed';
  }
  const direct = possible.filter(id => t.ready(id));
  if (!card.id || t.ready(card.id)) {
    if (direct.length) {
      const next = (from+1)%t.n;
      // If the recipient acts first, a later player may still connect
      // the focus. Track the physical blind slot for this round only.
      if (!card.id && next === to && fresh.includes(card) && single(direct) &&
          clue === direct[0][0] && possible.includes(step(direct[0],1))) {
        const slot = t.seats(to).filter(p => p !== from).map(p => blind(t.hands[p]))
          .find(c => c?.id === direct[0]);
        if (slot) card.connector = {order:slot.order,id:slot.id,expires:t.turn+t.n-1};
      }
      if (!card.id && next !== to) {
        const delayed = possible.filter(id => (t.ready(step(id,-1)) ||
          (t.level >= 11 && bridge(t,from,to,id,orders))) &&
          !t.seats(from).some(p => t.hands[p].some(c => c.marked && c.id === id)));
        const before = delayed.map(id => id[0]+(t.stacks[id[0]]+1));
        // Watch a possible prompt as well as the blind slot. A receiver
        // cannot see which interpretation the intervening player adopted.
        const prompts = t.hands[next].filter(c => c.marked && !c.trash &&
          before.some(id => c.possible.includes(id) && (!c.guess?.length || c.guess.includes(id))));
        const candidate = prompts[0] ?? blind(t.hands[next]);
        if (candidate && delayed.length) t.follow = {
          card, order:candidate.order, before, delayed, prompts:prompts.map(c => c.order),
          expires:t.turn+1, next
        };
      }
      promise(card,direct);
      return kind;
    }
  }
  const goals = card.id ? [card.id] : possible;
  const routes = goals.map(id => ({id,path:route(t,from,to,id,orders)}))
    .filter(r => r.path.length).sort((a,b) => a.path.length-b.path.length);
  const next = (from+1)%t.n;
  const first = blind(t.hands[next]);
  const linked = t.level >= 11 && card.id && bridge(t,from,to,card.id,orders);
  if (linked?.length && !routes.length && first?.id && t.ready(first.id) && first.id[0] !== card.id[0] &&
      next !== to && !t.hands[next].some(c => c.task || (c.marked && c.possible.includes(card.id[0]+(t.stacks[card.id[0]]+1))))) {
    for (const x of linked) promise(x.card,[x.need]);
    promise(first,[first.id]);
    first.task = {kind:'bluff',since:t.turn};
    promise(card,[card.id]);
    return 'bluff';
  }
  const bluff = t.level >= 11 && first && !orders.includes(first.order) &&
    (next !== to || /[1-5]/.test(clue)) && !t.hands[next].some(c => c.task || (c.marked && goals.some(id => c.possible.includes(step(id,-1))))) &&
    goals.some(id => t.ready(step(id,-1))) && first.id && t.ready(first.id) &&
    !goals.some(id => step(id,-1) === first.id);
  if (t.level >= 11 && to !== next && card.id && !first?.id && first &&
      goals.some(id => t.ready(step(id,-1))) && !routes.length &&
      !t.hands[next].some(c => c.task || (c.marked && c.possible.includes(step(card.id,-1))))) {
    const playable = t.options(first).filter(id => t.ready(id));
    if (playable.length) {
      promise(first,playable);
      first.task = {kind:'bluff',since:t.turn};
      return 'bluff';
    }
  }
  if (!routes.length && !bluff) return 'unresolved';
  const path = routes[0]?.path ?? [{p:next,card:first,need:first.id,kind:'bluff'}];
  const options = routes.length ? routes.filter(r => r.path.length === path.length).map(r => r.id)
    : goals.filter(id => t.ready(step(id,-1)));
  promise(card,options);
  if (t.level >= 10 && path[0].p !== next && path[0].kind === 'finesse' &&
      t.hands[from].some(c => c.marked && c.id === path[0].need && c.possible.length > 1))
    path[0].kind = 'certain';
  // A rank clue can imply the same blind slot in several suits. Keep
  // the alternatives until that physical card is revealed.
  const self = path[0].kind === 'finesse' && path[0].p === to && !path[0].card.id;
  const alternatives = self ? routes.filter(r => r.path.length === path.length &&
    r.path[0].card.order === path[0].card.order && r.path[0].kind === 'finesse') : [];
  const chain = {from,to,focus:card.order,options,path,created:t.turn,alternatives};
  t.waiting.push(chain);
  activate(t,chain);
  return path[0].kind;
}

function activate(t,chain) {
  const first = chain.path[0];
  if (!first) return;
  const {card,need,kind} = first;
  const needs = chain.alternatives?.length > 1
    ? [...new Set(chain.alternatives.map(r => r.path[0].need))] : [need];
  card.task = {need:needs.length === 1 ? need : undefined,kind,since:chain.created};
  promise(card,needs);
}

// A failed connection invalidates the inferred play, not the clue itself.
// A later explicit clue or promise can make the card playable again.
export function retract(card) {
  if (!card) return;
  card.guess = undefined;
  card.task = undefined;
  card.hold = true;
}

export function advance(t,e) {
  for (const card of t.hands[t.me]) {
    const link = card.connector;
    if (!link) continue;
    if (link.expires < t.turn || link.order === e.order) card.connector = undefined;
    if (link.expires < t.turn || link.order !== e.order || e.type !== 'play' ||
        e.id !== link.id || card.hold || card.task || card.trash || single(card.guess) !== e.id) continue;
    const target = step(e.id,1);
    if (!card.excluded?.has(target) && t.options(card).includes(target) && !t.dead(target))
      promise(card,[target]);
  }
  const keep = [];
  for (const chain of t.waiting) {
    if (chain.focus === e.order) {
      chain.path[0].card.task = undefined;
      continue;
    }
    let head = chain.path[0];
    if (chain.alternatives?.length && head.card.order === e.order && e.type === 'play') {
      const connected = chain.alternatives.filter(r => r.path[0].need === e.id);
      if (connected.length) {
        const focus = t.hands[chain.to].find(c => c.order === chain.focus);
        if (focus) promise(focus,connected.map(r => r.id));
        chain.path = connected[0].path;
        head = chain.path[0];
      }
      chain.alternatives = undefined;
    }
    if (t.level >= 11 && e.type === 'play' && e.p === (chain.from+1)%t.n &&
        chain.created+1 === t.turn && head.p !== e.p && head.p === chain.to &&
        chain.path.length === 1 && !head.card.marked) {
      head.card.task = head.card.guess = undefined;
      const focus = t.hands[chain.to].find(c => c.order === chain.focus);
      if (focus) focus.guess = focus.possible.filter(id => t.ready(step(id,-1)) || step(id,-1) === e.id);
      continue;
    }
    if (head.card.order !== e.order && !(e.type === 'play' && e.id === head.need)) {
      if (head.p === e.p && e.type === 'discard' && !head.card.marked) {
        // If an earlier player passed, a later copy can be the intended connector.
        const seats = t.seats(chain.from);
        const later = seats.slice(seats.indexOf(head.p)+1).filter(p => p !== chain.to);
        const alternate = later.map(p => ({p,card:blind(t.hands[p])})).find(({card}) =>
          card && card.order !== e.order && (card.id ? card.id === head.need : card.possible.includes(head.need)));
        head.card.task = head.card.guess = undefined;
        if (t.level >= 5 && alternate) {
          Object.assign(head,alternate);
          activate(t,chain);
          keep.push(chain);
        }
        continue;
      }
      keep.push(chain);
      continue;
    }
    head.card.task = undefined;
    if (e.type !== 'play') {
      if (e.type === 'misplay') retract(t.hands[chain.to].find(c => c.order === chain.focus));
      continue;
    }
    if (e.id !== head.need && head.kind !== 'bluff') {
      const isBluff = t.level >= 11 && head.p === (chain.from+1)%t.n &&
        chain.created+1 === t.turn && head.kind === 'finesse' &&
        chain.path.slice(1).every(x => x.kind === 'prompt');
      if (isBluff) for (const x of chain.path.slice(1)) promise(x.card,[x.need]);
      if (!isBluff && t.level >= 5) {
        const next = t.hands[head.p].find(c => !protectedCard(c) && c.order !== chain.focus);
        if (next && next.possible.includes(head.need)) {
          head.card = next;
          activate(t,chain);
          keep.push(chain);
        }
      }
      continue;
    }
    chain.alternatives = undefined;
    chain.path.shift();
    if (chain.path.length) {
      activate(t,chain);
      keep.push(chain);
    }
  }
  t.waiting = keep;
}
