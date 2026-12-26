import { Lobby } from './live.js';

export function configuration(env) {
  const owners = (env.HANABI_OWNERS ?? '').split(',').map(x => x.trim()).filter(Boolean);
  const level = Number(env.HANABI_LEVEL ?? 11);
  if (!owners.length || !Number.isInteger(level) || level<1 || level>11)
    throw Error('Set HANABI_OWNERS and a level from 1 to 11');
  const slots = new Set(Object.keys(env).flatMap(k => /^HANABI_(USERNAME|PASSWORD)(\d+)$/.exec(k)?.slice(2) ?? []));
  const users = new Set();
  const accounts = [];
  for (const suffix of slots) {
    const username = env['HANABI_USERNAME'+suffix]?.trim();
    const password = env['HANABI_PASSWORD'+suffix];
    if (!username && !password) continue;
    if (!username || !password || users.has(username.toLowerCase())) throw Error('Check account '+suffix);
    users.add(username.toLowerCase());
    const mode=env['HANABI_MODE'+suffix] ?? env.HANABI_MODE ?? 'hgroup';
    if (!['hgroup','rz'].includes(mode)) throw Error('Expected hgroup or rz for account '+suffix);
    accounts.push({username,password,owners,level,...(mode==='rz' ? {mode} : {})});
  }
  if (!accounts.length) throw Error('Configure an account in .env');
  return accounts;
}

export async function login(account, origin='https://hanab.live') {
  const body = new URLSearchParams({
    client:'bot',createAccount:'false',username:account.username,password:account.password
  });
  const response = await fetch(origin+'/login',{method:'POST',body,signal:AbortSignal.timeout(15000),redirect:'error'});
  await response.body?.cancel();
  const pairs = response.headers.getSetCookie().map(line => line.split(';',1)[0]);
  if (!response.ok || !pairs.length) throw Error('Login rejected: '+response.status);
  const url = new URL('/ws?client=bot',origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(url,{headers:{Cookie:pairs.join('; ')}});
}

async function run(account) {
  const socket = await login(account);
  const lobby = new Lobby(frame => socket.send(JSON.stringify(frame)),account.owners,account.level,account.mode);
  socket.onopen = () => console.log('Online:',account.username);
  socket.onmessage = ({data}) => {
    try { lobby.receive(JSON.parse(data)); }
    catch {
      console.error('Invalid game stream for',account.username);
      socket.close();
    }
  };
  socket.onerror = () => console.error('Connection error for',account.username);
  socket.onclose = () => {
    console.error('Disconnected:',account.username);
    process.exitCode = 1;
  };
}

if (import.meta.main) {
  for (const account of configuration(process.env)) {
    run(account).catch(() => {
      console.error('Could not sign in:',account.username);
      process.exitCode = 1;
    });
  }
}
