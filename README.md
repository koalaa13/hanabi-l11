# Hanabi L11

Independent, deterministic players for [Hanab Live](https://hanab.live/lobby). Choose between [Reactor Zero](REACTOR_ZERO.md) and H-Group. The default engine targets [H-Group levels 1–11](https://hanabi.github.io/learning-path) in **No Variant**, for two to five players. This is an experimental implementation. It can make mistakes, particularly when a clue has several plausible explanations.

The client, convention engine, simulator and tests use only Node.js built-ins. There are no package dependencies, external engines, training sets or inference services. Each account has separate state. The standard deck is constructed locally.

## Try a game offline

Use Node.js 24.2 or later. No installation step or account is needed after cloning.

```sh
git clone https://github.com/koalaa13/hanabi-l11.git
cd hanabi-l11
npm test
npm run simulate -- 3 10 1000 11
npm run simulate -- 3 10 1000 rz
TRACE=1 npm run simulate -- 3 1 1000 11
```

Arguments are player count, number of games, first seed and H-Group level or `rz`. Local seeds do not correspond to Hanab Live seeds. Trace output includes the simulator's ground truth on failed plays. The players only receive their own redacted event streams.

## Invite a player online

1. Prepare one existing Hanab Live account for each bot. Keep your human account separate. The client does not create accounts.
2. Run `cp .env.example .env` and `chmod 600 .env`. Put your exact human username in `HANABI_OWNERS`. Use commas for multiple authorized users.
3. Set `HANABI_USERNAME1` and `HANABI_PASSWORD1`. Quote passwords containing a hash. Add numbered pairs for other players or leave unused pairs empty. Keep the file private.
4. Set `HANABI_LEVEL` from 1 to 11 and run `npm start`. The default is 11. Use the same level for all seats and agree on conventions with your partners.
5. Create a standard No Variant table. Invite each account with a private message, replacing BirdOne with its username.

| Chat message | Result |
| --- | --- |
| `/pm BirdOne /join` | Join the sender's open table or return to their shared replay |
| `/pm BirdOne /join PASSWORD` | Join a password-protected table |
| `/pm BirdOne /rz` | Select Reactor Zero between games |
| `/pm BirdOne /hgroup` | Return to H-Group between games |
| `/pm BirdOne /settings` | Show the current convention |
| `/pm BirdOne /leave` | Leave a pregame or shared replay |

Only private commands from the allowlist are accepted. Each account handles one table. Start the game after the seats fill. Restart the process after a disconnect to reattend the first active game. Keep the same level when rejoining. After the game, bots stay in the shared replay. The leader can restart immediately or return to the pregame at the same table. Each restart loads a fresh game and notebook.

If a bot has left, send it `/join` privately while leading the original shared replay. The bot looks for one shared replay with both names in the player list. A pregame invitation takes priority and switches the bot away from the replay. Opening a historical replay does not restore the original table.

## Reading bot notes in replays

Open a completed game and inspect the notes on a card. Each bot writes under its own username. During play, other players cannot see these notes. Spectators with access to notes may see them. The engine never reads notes to make a decision.

A section such as `#38 possible R4/G4/P4, infer R4, prompt, playable, PLAY` describes the bot's view going into turn 38. The letters stand for red, yellow, green, blue and purple. `known` and `possible` reflect card constraints and visible copies. `infer` is a convention-based hypothesis. `playable` describes a belief, while `PLAY` or `DISCARD` reports the selected action. `hold` suspends a previous play inference. The giver can also write a clue interpretation such as `#14 gave P: bluff` on another player's focus card.

[Notes](src/notes.js) follow the physical card across draws. The client sends changes only and keeps the latest complete turn sections within the server's 300-character limit per card and author. Reconnecting restores existing notes. Completed games cannot be annotated retroactively.

## Replay regression checks

Run `node --test test/replay.test.js test/notes.test.js`. The [fixtures](test/fixtures) contain standard decks and recorded moves without player names or notes. [Game 2109233](https://hanab.live/replay/2109233) covers prompts, tempo and strike recovery. [Game 2109272](https://hanab.live/replay/2109272) covers the focused two after a self-finesse, an already playable one and a bluff with both copies of the apparent connector visible. [Game 2109278](https://hanab.live/replay/2109278) covers a known connector in the giver’s hand and a rank clue with both immediate and delayed interpretations. [Game 2109800](https://hanab.live/replay/2109800) covers visible duplicates before a scream and Good Touch deductions after clued cards leave the table. [Game 2109808](https://hanab.live/replay/2109808) checks a blue connection across an intervening clue and a purple critical save resolved by later plays. [Game 2109818](https://hanab.live/replay/2109818) covers an inferred duplicate, a direct play versus a trash chop move and two fours first touched together. Tests replay the recorded prefix separately for each seat, hide private draws and check the original strike and alternative successful prompt independently. These checks do not predict the final score of a different game.

## How H-Group decisions work

- [Cards](src/cards.js) tracks public clues, negative information, remaining copies, protection and seat-specific knowledge. Newest cards come first. Stable order numbers identify physical cards across draws.
- [Clues](src/clues.js) identifies focus, searches for connecting cards and keeps pending sequences. A guess can change when a player passes or reveals a different card. Hard constraints survive reinterpretation.
- [Events](src/events.js) handles public plays, discards, misplays, transfers and the final round.
- [Decision policy](src/choose.js) generates legal clues and scores them. Before sending a clue it estimates the interpretation at other seats, keeping the giver's hand hidden. It also considers urgent saves, promised plays and discards.
- [Live adapter](src/live.js) translates [server frames](https://github.com/Hanabi-Live/hanabi-live/blob/main/packages/data/src/generated/protocol.ts) into the same events used by the [simulator](src/simulate.js). Login uses bot mode over HTTPS and an authenticated WebSocket.

See [convention coverage](CONVENTIONS.md) for limitations. A level selects rules, not a guarantee of perfect compliance or a particular score.

## H-Group self-play sample

Level 11, standard deck, seeds 1000–1099 at each table size. Each three-strike loss counts as zero. The same policy plays all seats, so these measurements cannot establish compatibility with human players.

| Players | Games | Mean out of 25 | Perfect | Three strikes |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 100 | 21.64 | 20 | 0 |
| 3 | 100 | 20.77 | 12 | 5 |
| 4 | 100 | 18.08 | 5 | 17 |
| 5 | 100 | 14.80 | 0 | 25 |

```sh
for n in 2 3 4 5; do node src/simulate.js "$n" 100 1000 11; done
```
