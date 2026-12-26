import { deck, matches } from './cards.js';
import {engine} from './engine.js';

export function shuffle(seed) {
  const cards = deck();
  let x = seed >>> 0;
  for (let i=cards.length-1; i>0; i--) {
    x = (Math.imul(x,1664525)+1013904223) >>> 0;
    const j = Math.floor(x/4294967296*(i+1));
    [cards[i],cards[j]] = [cards[j],cards[i]];
  }
  return cards;
}

export function simulate(n, seed, level=11, trace=false) {
  const {Table,observe,choose}=engine(level==='rz'?'rz':'hgroup');
  const cards = shuffle(seed);
  const views = Array.from({length:n},(_,p) => new Table(n,p,level));
  const board = views[0];
  let cursor = 0;
  const draw = p => {
    for (const t of views) observe(t,{type:'draw',order:cursor,p,id:p === t.me ? undefined : cards[cursor]});
    cursor++;
  };
  for (let p=0;p<n;p++) for (let i=0;i<(n<4?5:4);i++) draw(p);
  let p=0;
  while (board.finalTurns !== 0 && board.strikes < 3 && board.score < 25) {
    if (board.turn > 150) throw Error('Exceeded turn limit');
    const view = views[p];
    const e = choose(view);
    if (e.type === 'clue') {
      const touched = view.hands[e.to].filter(c => matches(cards[c.order],e.clue)).map(c => c.order);
      if (!board.tokens || e.to === p || !touched.length || String(touched) !== String(e.orders)) throw Error('Illegal clue');
    } else {
      if (e.type === 'discard' && board.tokens === 8) throw Error('Illegal discard');
      const c = view.hands[p].find(c => c.order === e.order);
      if (!c || c.id) throw Error('Invalid or exposed hand');
      e.p = p;
      e.id = cards[e.order];
      if (e.type === 'play' && !view.ready(e.id)) {
        e.type = 'misplay';
        if (trace) console.log('Miss:',c);
      }
    }
    const readings = views.map(v => observe(v,e));
    if (trace) console.log(board.turn,p,JSON.stringify(e),readings.join('/'));
    if (e.type !== 'clue' && cursor < 50 && board.strikes < 3 && board.score < 25) draw(p);
    p = (p+1)%n;
  }
  return {score:board.strikes === 3 ? 0 : board.score, strikes:board.strikes, turns:board.turn};
}

if (import.meta.main) {
  const [players=3,games=10,seed=0] = process.argv.slice(2,5).map(Number);
  const level=process.argv[5]==='rz' ? 'rz' : Number(process.argv[5] ?? 11);
  if (!Number.isSafeInteger(games) || games<1 || !Number.isSafeInteger(seed)) throw Error('Invalid games or seed');
  let total=0, perfect=0, losses=0;
  for (let i=0;i<games;i++) {
    const result = simulate(players,seed+i,level,process.env.TRACE === '1');
    if (games<=10) console.log(seed+i,result);
    total+=result.score;
    perfect+=Number(result.score===25);
    losses+=Number(result.strikes===3);
  }
  console.log({players,games,seed,level,average:total/games,perfect,losses});
}
