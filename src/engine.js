import {Table} from './cards.js';
import {observe} from './events.js';
import {choose} from './choose.js';
import {ReactorTable,observe as react} from './reactor-zero/table.js';
import {choose as chooseReaction} from './reactor-zero/choose.js';

export function engine(mode) {
  if (mode==='rz') return {Table:ReactorTable,observe:react,choose:chooseReaction};
  if (mode==='hgroup') return {Table,observe,choose};
  throw Error('Expected hgroup or rz');
}
