import {chop, focus} from './cards.js';

const limit = 300;
const separator = ' | ';

// Hanab Live stores one string per card and author. Keep complete sections
// so both the classic popup and the turn-aware replay UI can read them.
export function appendSection(text,turn,body) {
  const parts = text ? text.split(separator) : [];
  const prefix = '#'+turn+' ';
  const last = parts.at(-1);
  if (last?.replace(/^#\d+ /,'') === body) return text;
  if (last?.startsWith(prefix)) parts.pop();
  parts.push((prefix+body).slice(0,limit));
  while (parts.join(separator).length > limit) parts.shift();
  return parts.join(separator);
}

function describe(t,c,action) {
  const facts = t.options(c);
  const guesses = c.guess?.length || c.excluded?.size ? t.beliefs(c) : [];
  const fields = [];
  if (facts.length === 1) fields.push('known '+facts[0]);
  else if (facts.length && facts.length <= 5) fields.push('possible '+facts.join('/'));
  if (guesses.length && guesses.length < facts.length) fields.push('infer '+guesses.join('/'));
  if (c.signal) fields.push('RZ '+c.signal);
  if (t.locked?.[t.me] && c===t.hands[t.me][0]) fields.push('RZ locked');
  if (c.moved) fields.push('chop moved');
  if (c.task) fields.push(c.task.kind);
  if (c.hold) fields.push('hold');
  else if (t.useless(c)) fields.push('trash');
  else if (t.playable(c)) fields.push('playable');
  if (action?.order === c.order) {
    if (action.type === 'discard' && c === (t.convention==='rz' ? t.chop(t.me) : chop(t.hands[t.me]))) fields.push('chop');
    fields.push(action.type.toUpperCase());
  }
  return fields.join(', ');
}

export class Notebook {
  saved = new Map();
  // Only the player's own sections may be used. Notes never feed decisions.
  restore(authors,name) {
    const mine = authors.find(a => !a.spectator && a.username === name);
    this.saved = new Map((mine?.notes ?? []).map((text,i) => [i,text]).filter(([,text]) => text));
  }
  collect(t,action,given) {
    const changes = [];
    const write = (order,turn,body) => {
      const previous = this.saved.get(order) ?? '';
      if (!body && !previous) return;
      const text = appendSection(previous,turn,body || 'unknown');
      if (text === previous) return;
      changes.push({order,text});
      this.saved.set(order,text);
    };
    // The current turn follows the last recorded action, including after a draw.
    for (const c of t.hands[t.me]) write(c.order,t.turn+1,describe(t,c,action));
    if (given) write(given.order,given.turn,'gave '+given.clue+': '+given.kind);
    return changes;
  }
}

// Capture focus before the clue changes which cards are protected.
export function clueNote(t,e) {
  if (e.type !== 'clue' || e.from !== t.me) return;
  if (t.convention==='rz') {
    const cards=t.hands[e.to].filter(c=>e.orders.includes(c.order));
    return {order:(cards.find(c=>!c.marked) ?? cards[0]).order,turn:t.turn+1,clue:e.clue};
  }
  return {order:focus(t.hands[e.to],e.orders).card.order,turn:t.turn+1,clue:e.clue};
}
