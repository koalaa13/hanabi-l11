# Hanabi L11

Independent, deterministic players for [Hanab Live](https://hanab.live/lobby). The engine targets [H-Group levels 1–11](https://hanabi.github.io/learning-path) in **No Variant**, for two to five players. This is an experimental implementation. It can make mistakes, particularly when a clue has several plausible explanations.

The client, convention engine, simulator and tests use only Node.js built-ins. There are no package dependencies, external engines, imported game data, training sets or inference services. Each account has separate state. The standard deck is constructed locally.

## Try a game offline

Use Node.js 24.2 or later. No installation step or account is needed after cloning.

```sh
git clone https://github.com/koalaa13/hanabi-l11.git
cd hanabi-l11
npm test
npm run simulate -- 3 10 1000 11
TRACE=1 npm run simulate -- 3 1 1000 11
```

Arguments are player count, number of games, first seed and level. Local seeds do not correspond to Hanab Live seeds. Trace output includes the simulator's ground truth on failed plays. The players only receive their own redacted event streams.

## Invite a player online

1. Prepare one existing Hanab Live account for each bot. Keep your human account separate. The client does not create accounts.
2. Run `cp .env.example .env` and `chmod 600 .env`. Put your exact human username in `HANABI_OWNERS`. Use commas for multiple authorized users.
3. Set `HANABI_USERNAME1` and `HANABI_PASSWORD1`. Quote passwords containing a hash. Add numbered pairs for other players or leave unused pairs empty. Keep the file private.
4. Set `HANABI_LEVEL` from 1 to 11 and run `npm start`. The default is 11. Use the same level for all seats and agree on conventions with your partners.
5. Create a standard No Variant table. Invite each account with a private message, replacing BirdOne with its username.

| Chat message | Result |
| --- | --- |
| `/msg BirdOne /join` | Join the sender's open table |
| `/msg BirdOne /join PASSWORD` | Join a password-protected table |
| `/msg BirdOne /settings` | Show the configured level |
| `/msg BirdOne /leave` | Leave before the game starts |

Only private commands from the allowlist are accepted. Each account handles one table. Start the game after the seats fill. Restart the process after a disconnect to reattend the first active game. Keep the same level when rejoining. The client leaves the replay at game end.

The network adapter is tested with simulated server frames and a mocked login. Live play with real accounts has not been verified. Test at a private, untimed table first.

## How decisions work

- [Cards](src/cards.js) tracks public clues, negative information, remaining copies, protection and seat-specific knowledge. Newest cards come first. Stable order numbers identify physical cards across draws.
- [Clues](src/clues.js) identifies focus, searches for connecting cards and keeps pending sequences. A guess can change when a player passes or reveals a different card. Hard constraints survive reinterpretation.
- [Events](src/events.js) handles public plays, discards, misplays, transfers and the final round.
- [Decision policy](src/choose.js) generates legal clues and scores them. Before sending a clue it estimates the interpretation at other seats, keeping the giver's hand hidden. It also considers urgent saves, promised plays and discards.
- [Live adapter](src/live.js) translates [server frames](https://github.com/Hanabi-Live/hanabi-live/blob/main/packages/data/src/generated/protocol.ts) into the same events used by the [simulator](src/simulate.js). Login uses bot mode over HTTPS and an authenticated WebSocket.

See [convention coverage](CONVENTIONS.md) for limitations. A level selects rules, not a guarantee of perfect compliance or a particular score.

## Reproducible self-play sample

Level 11, standard deck, seeds 1000–1099 at each table size. Each three-strike loss counts as zero. The same policy plays all seats, so these measurements cannot establish compatibility with human players.

| Players | Games | Mean out of 25 | Perfect | Three strikes |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 100 | 20.02 | 7 | 0 |
| 3 | 100 | 19.74 | 5 | 7 |
| 4 | 100 | 19.01 | 1 | 7 |
| 5 | 100 | 14.58 | 0 | 23 |

```sh
for n in 2 3 4 5; do node src/simulate.js "$n" 100 1000 11; done
```
