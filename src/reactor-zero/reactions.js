import {suits,rank,copies} from '../cards.js';

export function reaction(t,e) {
  const seats=t.seats(e.from);
  const color=suits.indexOf(e.clue);
  return {
    seats:seats.slice(0,seats.indexOf(e.to)+1), from:e.from,
    width:t.n<4 ? 5 : 4, sum:color<0 ? Number(e.clue) : color+1,
    odd:color>=0, stacks:{...t.stacks}, lost:{...t.lost}, index:0
  };
}

export function consume(chain,slot,play) {
  chain.sum-=slot;
  if (play) chain.odd=!chain.odd;
  chain.index++;
}

// Targets use pre-clue stacks and slots. Only later hands are visible to
// every earlier reactor and the giver. Never consult the acting seat's IDs.
function targets(t,q,i,later) {
  const hand=t.hands[q.seats[i]];
  const end=i===q.seats.length-1;
  const cards=hand.map((c,j)=>({
    slot:j+1,id:c.id,away:rank(c.id)-q.stacks[c.id[0]]-1,
    dead:rank(c.id)<=q.stacks[c.id[0]] ||
      Array.from({length:rank(c.id)},(_,k)=>c.id[0]+(k+1)).some(x=>q.lost[x]===copies(x))
  }));
  const same=c=>cards.some(x=>x!==c && x.id===c.id);
  const blocked=c=>later.some(x=>x.play && x.id[0]===c.id[0] && rank(x.id)<=rank(c.id));
  const play=cards.filter(c=>!c.dead && c.away<=i && !blocked(c))
    .sort((a,b)=>a.away-b.away).map(c=>({...c,play:true}));
  // The latest possible connector takes precedence over unrelated plays.
  for (const target of later.filter(x=>x.play)) {
    const suit=target.id[0];
    let need=rank(target.id)-1;
    while (later.some(x=>x.play && x.id===suit+need)) need--;
    if (need<=t.stacks[suit]) continue;
    const forced=play.find(c=>c.id===suit+need);
    if (forced) return [forced];
  }
  const discard=cards.filter(c=>c.dead || same(c) || later.some(x=>x.play && x.id===c.id));
  const outside=t.seats(q.from).filter(p=>!q.seats.slice(0,i+1).includes(p));
  for (const c of cards) {
    if (!discard.includes(c) && outside.some(p=>t.hands[p].some(x=>x.id===c.id))) discard.push(c);
  }
  if (end && hand.length===q.width) discard.push(cards.at(-1));
  const sacrifice=cards.filter(c=>q.lost[c.id]<copies(c.id)-1 && !discard.includes(c))
    .sort((a,b)=>b.away-a.away || rank(b.id)-rank(a.id));
  const drops=[...discard,...sacrifice].map(c=>({...c,play:false,lock:end && c.slot===q.width}));
  // Beyond Cathy only the first play and first discard are normal targets.
  if (i>1) return [...play.slice(0,1),...drops.slice(0,1)];
  return [...play,...drops];
}

// Work backwards. Retarget earlier hands first. A suffix must work for
// some identity in the first slot's public empathy, never just by luck
// with the giver's privileged view of that slot.
export function decodeReaction(t,q) {
  const start=q.index;
  const hand=t.hands[q.seats[start]];
  function search(i,sum,odd,later) {
    if (i>start) {
      const list=targets(t,q,i,later);
      for (const x of list) {
        const result=search(i-1,sum-x.slot,odd!==x.play,[x,...later]);
        if (result) return result;
      }
      return;
    }
    const slot=((sum-1)%q.width+q.width)%q.width+1;
    const card=hand[slot-1];
    if (!card) return;
    const lock=start===q.seats.length-1 && !odd && slot===q.width;
    const visible=t.seats(q.from).filter(p=>!q.seats.slice(0,start+1).includes(p)).flatMap(p=>t.hands[p]);
    const possible=t.publicOptions(card).filter(id=>t.lost[id]+Number(t.stacks[id[0]]>=rank(id))+
      visible.filter(c=>c.id===id).length<copies(id));
    const valid=possible.filter(id=>{
      if (odd ? !t.ready(id) : !lock && (t.last(id) || t.tokens===8)) return false;
      const tops={...t.stacks};
      if (odd) tops[id[0]]++;
      let tokens=t.tokens+Number(!odd && !lock || odd && rank(id)===5);
      for (const [j,a] of later.entries()) {
        if (!a.play && later.slice(j+1).some(x=>x.play && x.away>0) &&
            t.hands[q.seats[start+j+1]].some(c=>q.stacks[c.id[0]]+1===rank(c.id))) return false;
        if (a.play) {
          if (tops[a.id[0]]+1!==rank(a.id)) return false;
          tops[a.id[0]]++;
          if (rank(a.id)===5) tokens++;
        } else if (!a.lock && (tokens++>=8 || t.last(a.id))) return false;
      }
      return true;
    });
    if (!valid.length) return;
    return {slot,play:odd,lock,possible:valid,later};
  }
  return search(q.seats.length-1,q.sum,q.odd,[]);
}
