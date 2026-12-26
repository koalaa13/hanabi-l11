import { suits } from './cards.js';
import {engine} from './engine.js';
import { Notebook, clueNote } from './notes.js';

export function encode(action) {
  if (action.type !== 'clue') return {type:action.type, order:action.order};
  const color = suits.indexOf(action.clue);
  const clue = color < 0 ? {type:'rank',rank:Number(action.clue)} : {type:'color',color};
  return {type:'clue',receiverIndex:action.to,clue};
}

export function decode(event,seat) {
  const {type,playerIndex:p,order,identity,clue} = event;
  if (type === 'clue') return {
    type,from:p,to:event.receiverIndex,orders:event.orders,
    clue:clue.type === 'color' ? suits[clue.color] : String(clue.rank)
  };
  if (type === 'draw' && p === seat) return {type,p,order};
  if (!identity || !['play','discard','misplay','draw'].includes(type)) throw Error('Unsupported event');
  return {type,p,order,id:suits[identity.suitIndex]+identity.rank};
}

export class Match {
  notebook = new Notebook();
  constructor(setup,level,mode='hgroup') {
    this.engine=engine(mode);
    if (setup.mode.type !== 'playing' || setup.options.variantRecipe !== 'r-y-g-b-p' || setup.deckCards)
      throw Error('Expected a standard five-suit game');
    this.initial = [setup.playerNames.length,setup.mode.ourPlayerIndex,level];
    this.sent = -1;
  }
  update(events,reset=false) {
    const {Table,observe,choose}=this.engine;
    this.notes = [];
    if (reset) this.table = new Table(...this.initial);
    const t = this.table;
    if (!t || this.finished) return;
    const boundary = events.findLast(e => e.type === 'turn');
    if (events.some(e => e.type === 'gameOver') || (boundary && boundary.currentPlayerIndex == null)) {
      this.finished = true;
      return;
    }
    if (!reset && boundary && boundary.turn <= this.lastBoundary) return;
    if (!reset && !boundary && events.every(e => e.type === "draw" && e.order < 50-t.left)) return;
    let given;
    for (const event of events) {
      if (event.type === 'turn') continue;
      const e = decode(event,t.me);
      const note = !reset && clueNote(t,e);
      const kind = observe(t,e);
      if (note) given = {...note,kind};
    }
    if (!boundary && !reset) return;
    this.lastBoundary = boundary?.turn ?? 0;
    let action;
    if ((boundary?.currentPlayerIndex ?? 0) === t.me && t.turn > this.sent) {
      this.sent = t.turn;
      action = encode(choose(t));
    }
    this.notes = this.notebook.collect(t,action,given);
    return action;
  }
}

export class Lobby {
  constructor(send,owners,level=11,mode='hgroup') {
    this.mode=mode;
    this.send = send;
    this.owners = new Set(owners);
    this.level = level;
    this.tables = new Map();
    this.pending = new Map();
    this.serial = 0;
  }
  request(request,data,done) {
    const id = ++this.serial;
    if (done) this.pending.set(id,done);
    this.send({id,request,data});
  }
  message({kind,text}) {
    if (kind.type !== 'private' || kind.recipient !== this.name || kind.author.type !== 'user') return;
    const recipient = kind.author.username;
    if (!this.owners.has(recipient)) return;
    const reply = text => this.request('chatPm',{recipient,text});
    if (text==='/rz' || text==='/hgroup') {
      if (this.started) return reply('Change conventions between games.');
      this.mode=text.slice(1);
    }
    if (['/settings','/rz','/hgroup'].includes(text))
      return reply((this.mode==='rz' ? 'Reactor Zero' : 'H-Group level '+this.level)+' / No Variant');
    if (text === '/leave' && this.active != null && !this.started)
      return this.request(this.reviewing ? 'tableUnattend' : 'tableLeave',{tableId:this.active});
    if (!/^\/join( |$)/.test(text)) return;
    if ((this.active != null && !this.reviewing) || this.joining) return reply('Already seated or joining.');
    const table = [...this.tables.values()].find(t => t.phase.type === 'pregame' && t.playerNames.includes(recipient));
    if (!table) {
      if (this.reviewing) return reply('Ready for a restart.');
      const replays = [...this.tables.values()].filter(t => t.phase.type === 'sharedReplay' &&
        t.owner?.username === recipient && t.playerNames.includes(recipient) && t.playerNames.includes(this.name));
      if (replays.length !== 1) return reply('Please open a seat or lead a single shared replay we played together.');
      this.joining = true;
      return this.request('tableReattend',{tableId:replays[0].tableId},(_,err) => {
        this.joining = false;
        if (err) reply('Could not return to the replay.');
      });
    }
    if (table.settings.maxPlayers <= table.playerNames.length) return reply('Please open a seat first.');
    if (table.settings.options.variantRecipe !== 'r-y-g-b-p') return reply('Please select No Variant.');
    const data = {tableId:table.tableId};
    if (table.passwordProtected) {
      data.password = text.slice(6);
      if (!data.password) return reply('Use /join PASSWORD privately.');
    }
    this.joining = true;
    const join = () => this.request('tableJoin',data,(_,err) => {
      this.joining = false;
      if (err) reply('The server declined the invitation.');
    });
    if (!this.reviewing) return join();
    const previous = this.active;
    this.request('tableUnattend',{tableId:previous},(_,err) => {
      if (err || this.started) {
        this.joining = false;
        return reply('Could not leave the replay.');
      }
      if (this.active === previous) this.clearTable();
      join();
    });
  }
  clearTable() {
    this.active = this.match = undefined;
    this.started = this.reviewing = false;
  }
  receive(frame) {
    const {event,data,reply,error} = frame;
    if (reply != null) {
      const callback = this.pending.get(reply);
      this.pending.delete(reply);
      if (callback) callback(data,error);
      else if (error) console.error('Request failed',reply,error.code);
      return;
    }
    const tableId = data?.tableId;
    switch (event) {
      case 'welcome':
        this.name = data.username;
        for (const t of data.tables) this.tables.set(t.tableId,t);
        if (data.playingAtTables.length) this.request('tableReattend',{tableId:data.playingAtTables[0]});
        return;
      case 'table': this.tables.set(tableId,data); return;
      case 'tableRemoved':
        this.tables.delete(tableId);
        if (this.active === tableId && this.reviewing) this.clearTable();
        return;
      case 'chat': this.message(data); return;
      case 'tableJoined':
        if (this.active != null && this.active !== tableId) return;
        this.active = tableId;
        this.reviewing = data.stage === 'replay';
        if (this.reviewing) return;
        if (data.stage === 'pregame' || this.started) return;
        this.started = true;
        this.request('gameInitLoad',{tableId},(setup,err) => {
          if (tableId !== this.active) return;
          if (err) throw Error('Could not load game');
          this.match = new Match(setup,this.level,this.mode);
          this.request('gameStateLoad',{tableId});
        });
        return;
    }
    if (tableId == null || tableId !== this.active) return;
    if (event === 'tableLeft') return this.clearTable();
    if (event === 'gameFinished') {
      // Both restart modes reuse the table ID without a tableLeft event.
      this.match = undefined;
      this.started = false;
      this.reviewing = true;
      if (data.view?.canPlayAgain === false) this.request('tableUnattend',{tableId});
    } else if (this.match && (event === 'gameState' || event === 'gameEvent')) {
      const load = event === 'gameState';
      if (load) this.match.notebook.restore(data.notes ?? [],this.name);
      const action = this.match.update(data.events,load);
      if (load) this.request('gameLoaded',{tableId});
      // Record the intent while the card is still in hand. Never wait for
      // the server to acknowledge a note before submitting the move.
      for (const note of this.match.notes) this.request('note',{tableId,...note});
      if (action) this.request('playerAction',{tableId,action});
    }
  }
}
