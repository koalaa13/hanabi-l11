// A card identity is a two-character string. A physical card has a unique order.
export const suits = 'RYGBP';
export const ids = [...suits].flatMap(s => [1,2,3,4,5].map(n => s+n));
export const rank = id => Number(id[1]);
export const copies = id => [0,3,2,2,2,1][rank(id)];
export const deck = () => ids.flatMap(id => Array(copies(id)).fill(id));
export const matches = (id, clue) => id.includes(clue);
export const single = xs => xs?.length === 1 ? xs[0] : undefined;
export const protectedCard = c => c.marked || c.moved || c.task;
export const chop = hand => hand.findLast(c => !protectedCard(c));
export const blind = hand => hand.find(c => !protectedCard(c));
export const step = (id,n) => id[0]+(rank(id)+n);
export const oneOrder = hand => hand.filter(c => c.one && !c.trash).sort((a,b) =>
  Number(b.chopFocus)-Number(a.chopFocus) || Number(b.fresh)-Number(a.fresh) ||
  (a.fresh ? b.order-a.order : a.order-b.order));

export function focus(hand, orders) {
  const touched = hand.filter(c => orders.includes(c.order));
  const fresh = touched.filter(c => !protectedCard(c));
  const edge = chop(hand);
  const card = touched.includes(edge) ? edge : fresh[0] ?? touched[0];
  if (!card) throw Error('Empty clue');
  return { touched, fresh, card, edge };
}

export class Table {
  constructor(count, seat, level = 11) {
    if (!Number.isInteger(count) || count < 2 || count > 5 ||
        !Number.isInteger(seat) || seat < 0 || seat >= count ||
        !Number.isInteger(level) || level < 1 || level > 11) throw Error('Invalid table settings');
    this.n = count;
    this.me = seat;
    this.level = level;
    this.hands = Array.from({length:count}, () => []);
    this.stacks = Object.fromEntries([...suits].map(s => [s,0]));
    this.lost = Object.fromEntries(ids.map(id => [id,0]));
    this.tokens = 8;
    this.left = 50;
    this.turn = 0;
    this.strikes = 0;
    this.early = true;
    this.waiting = [];
  }
  seats(after) {
    return Array.from({length:this.n-1}, (_,i) => (after+1+i)%this.n);
  }
  draw(p, order, id) {
    this.hands[p].unshift({
      order, id: p === this.me ? undefined : id, possible: ids.slice(),
      fresh: order >= this.n*(this.n < 4 ? 5 : 4), chopFocus:false,
      marked:false, moved:false, one:false, trash:false
    });
    this.left--;
  }
  get score() { return Object.values(this.stacks).reduce((a,b) => a+b,0); }
  get pace() { return this.score + this.left + (this.finalTurns ?? this.n) - 25; }
  get end() { return this.level >= 8 && this.pace < this.n; }
  live(id) { return rank(id) > this.stacks[id[0]] && this.lost[id] < copies(id); }
  dead(id) {
    if (!this.live(id)) return true;
    for (let r=1; r<rank(id); r++) {
      const lower = id[0]+r;
      if (this.lost[lower] === copies(lower)) return true;
    }
    return false;
  }
  ready(id) { return !!id && this.stacks[id[0]]+1 === rank(id); }
  last(id) { return !this.dead(id) && copies(id)-this.lost[id] === 1; }
  // Only public facts and visible hands can remove identities from the local hand.
  options(c) {
    if (c.id) return c.possible;
    const visible = this.hands.flat().filter(x => x.id);
    return c.possible.filter(id => this.lost[id] + Number(this.stacks[id[0]] >= rank(id)) +
      visible.filter(x => x.id === id).length < copies(id));
  }
  beliefs(c) {
    const facts = this.options(c);
    const narrowed = facts.filter(id => c.guess?.includes(id));
    // Good Touch: an unresolved one stays playable as other suits start.
    // Keep the hard possibilities in case a later clue contradicts this.
    if (c.one && !c.hold && narrowed.length > 1) {
      const live = narrowed.filter(id => this.ready(id));
      if (live.length) return live;
    }
    const choices = narrowed.length ? narrowed : facts;
    if (!c.excluded || c.hold || c.task || c.trash) return choices;
    const remaining = choices.filter(id => !c.excluded.has(id));
    if (remaining.length) return remaining;
    // A soft exclusion can disprove a guess, never a direct clue.
    const alternatives = facts.filter(id => !c.excluded.has(id));
    return alternatives.length ? alternatives : facts;
  }
  useless(c) {
    const facts = this.options(c);
    if (c.trash || facts.every(id => this.dead(id))) return true;
    if (!c.marked || c.hold || !c.guess?.length || facts.some(id => this.last(id))) return false;
    return this.beliefs(c).every(id => this.dead(id));
  }
  playable(c) {
    if (this.useless(c) || c.hold) return false;
    const choices = this.beliefs(c);
    return choices.length > 0 && choices.every(id => this.ready(id));
  }
  loaded(p) { return this.hands[p].some(c => this.playable(c) || this.useless(c)); }
  move(p) {
    const c = chop(this.hands[p]);
    if (c && !this.end) c.moved = true;
  }
  covered(id) {
    return this.hands.some((hand,p) => hand.some(c => {
      if (!protectedCard(c)) return false;
      if (p !== this.me) return c.id === id;
      return !c.hold && !c.trash && single(this.beliefs(c)) === id;
    }));
  }
  threat(p) {
    const id = chop(this.hands[p])?.id;
    return id && !this.dead(id) && !this.covered(id) && (this.last(id) || this.ready(id) ||
      (rank(id) === 2 && !this.hands.flat().some(c => c.id === id && c !== chop(this.hands[p]))));
  }
  emergency(p) {
    if (!this.threat(p) || this.loaded(p)) return false;
    const edge = chop(this.hands[p]);
    return !this.hands.some(h => h.some(c => c !== edge && c.id === edge.id));
  }
  stall(p) {
    if (this.level >= 9) {
      if (this.tokens === 8 && this.turn > 0) return 4;
      if (!chop(this.hands[p]) && !this.loaded(p)) return 3;
      if (this.danger && chop(this.hands[p])?.possible.includes(this.danger)) return 2;
    }
    return Number(this.early);
  }
}
