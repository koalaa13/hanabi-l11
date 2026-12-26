import {Table, copies, rank, single, matches, suits} from '../cards.js';
import {reaction,consume,decodeReaction} from './reactions.js';

export class ReactorTable extends Table {
  constructor(count,seat) {
    super(count,seat);
    this.locked=Array(count).fill(false);
    this.convention='rz';
  }
  publicOptions(c) {
    return c.possible.filter(id=>this.lost[id]+Number(this.stacks[id[0]]>=rank(id))<copies(id));
  }
  beliefs(c) {
    const facts=this.options(c);
    const signal=facts.filter(id=>c.guess?.includes(id));
    return signal.length ? signal : facts;
  }
  useless(c) {
    return this.beliefs(c).every(id=>this.dead(id));
  }
  playable(c) {
    const ids=this.beliefs(c);
    return ids.length>0 && (ids.every(id=>this.ready(id)) ||
      (c.signal==='play' && ids.some(id=>this.ready(id))));
  }
  chop(p) { return this.hands[p].find(c=>!c.marked && !c.signal); }
  duplicate(p,c) {
    const id=single(this.publicOptions(c));
    return id && this.hands[p].some(x=>x!==c && single(this.publicOptions(x))===id);
  }
  lock(p) {
    this.locked[p]=true;
    for (const c of this.hands[p]) if (c.signal==='discard') c.signal=undefined;
  }
  signal(p,c,type,ids) {
    if (type==='lock') return this.lock(p);
    if (type==='play' && c.signal==='discard') return;
    this.locked[p]=false;
    c.signal=type;
    c.guess=type==='play' ? ids : undefined;
  }
}

// Locality: use only copies visible to both the giver and recipient.
function local(t,e,c) {
  const shared=t.hands.flatMap((h,p)=>p===e.from || p===e.to ? [] : h);
  return t.publicOptions(c).filter(id=>t.lost[id]+Number(t.stacks[id[0]]>=rank(id))+
    shared.filter(x=>x.id===id).length<copies(id));
}

export function applyClue(t,e) {
  const hand=t.hands[e.to];
  const touched=hand.filter(c=>e.orders.includes(c.order));
  const fresh=touched.filter(c=>!c.marked);
  const lockCard=hand.findLast(c=>!c.marked);
  const stable=(e.from+1)%t.n===e.to;
  const ready=ids=>ids.length>0 && ids.every(id=>t.ready(id));
  const newly=stable ? touched.filter(c=>!ready(local(t,e,c))) : [];
  for (const c of hand) {
    const hit=touched.includes(c);
    c.possible=c.possible.filter(id=>matches(id,e.clue)===hit);
    if (hit) c.marked=true;
  }
  if (!stable) {
    t.chain=reaction(t,e);
    return 'reactive';
  }
  const revealed=newly.filter(c=>ready(local(t,e,c)));
  if (revealed.length) {
    const seen=new Set();
    for (const c of revealed) {
      const ids=local(t,e,c);
      if (!ids.some(id=>seen.has(id))) t.signal(e.to,c,'play',ids);
      for (const id of ids) seen.add(id);
    }
    return 'play reveal';
  }
  const first=fresh[0] ?? touched[0];
  const ids=local(t,e,first);
  if (fresh.length && !suits.includes(e.clue) && !(
    ids.some(id=>t.ready(id)) && ids.every(id=>t.dead(id) || t.ready(id)))) {
    if (fresh.includes(lockCard)) {
      t.lock(e.to);
      return 'lock';
    }
    const trash=touched.find(c=>local(t,e,c).every(id=>t.dead(id)) || t.duplicate(e.to,c));
    const drop=trash ?? hand.slice(hand.indexOf(first)+1).find(c=>!c.marked);
    if (!drop || local(t,e,drop).every(id=>t.last(id))) return 'stall';
    t.signal(e.to,drop,'discard');
    return trash ? 'trash reveal' : 'discard';
  }
  const plays=ids.filter(id=>t.ready(id));
  if (!plays.length) return 'stall';
  t.signal(e.to,first,'play',plays);
  return 'play';
}

function prepare(t) {
  const q=t.chain;
  if (!q || q.seats[q.index]!==t.me) return;
  const action=decodeReaction(t,q);
  if (!action) {
    t.chain=undefined;
    t.pause=true;
    return;
  }
  const card=t.hands[t.me][action.slot-1];
  const type=action.lock ? 'lock' : action.play ? 'play' : 'discard';
  t.signal(t.me,card,type,action.possible);
  if (!action.lock) t.pending={type,order:card.order};
}

export function observe(t,e) {
  if (e.type==='draw') {
    t.draw(e.p,e.order,e.id);
    if (!t.left) t.finalTurns=t.n;
    return;
  }
  t.pause=false;
  const q=t.chain;
  const p=e.type==='clue' ? e.from : e.p;
  const reacting=q && q.seats[q.index]===p;
  const delayed=p===t.me && t.pending && (t.pending.order!==e.order || t.pending.type!==e.type);
  t.pending=undefined;
  let kind=e.type;
  if (e.type==='clue') {
    t.chain=undefined;
    kind=applyClue(t,e);
    t.tokens--;
  } else {
    const hand=t.hands[p];
    const index=hand.findIndex(c=>c.order===e.order);
    if (index<0) throw Error('Missing card');
    const card=hand[index];
    const error=e.type==='misplay' || (e.type==='discard' && t.last(e.id));
    if (reacting) {
      consume(q,index+1,e.type==='play');
      if (error || delayed || q.index===q.seats.length) t.chain=undefined;
      if (error && (p+1)%t.n===t.me) t.pause=true;
    } else if (t.n>=3 && t.end && !t.tokens && e.type==='discard' && !card.signal &&
        hand.find(c=>t.publicOptions(c).every(id=>t.dead(id)))!==card) {
      const target=t.seats(p).slice(0,(t.finalTurns ?? t.n)-1).reverse().find(s=>{
        const c=t.hands[s][index];
        return c && (c.id ? t.ready(c.id) : t.options(c).some(id=>t.ready(id)));
      });
      if (target===t.me) {
        const c=t.hands[target][index];
        t.signal(target,c,'play',t.options(c).filter(id=>t.ready(id)));
        kind='positional';
      }
    }
    hand.splice(index,1);
    if (e.type==='play') {
      t.stacks[e.id[0]]++;
      if (rank(e.id)===5) t.tokens=Math.min(8,t.tokens+1);
    } else {
      t.lost[e.id]++;
      if (e.type==='misplay') t.strikes++;
      else t.tokens=Math.min(8,t.tokens+1);
    }
  }
  if (t.finalTurns!=null) t.finalTurns--;
  t.turn++;
  prepare(t);
  return kind;
}
