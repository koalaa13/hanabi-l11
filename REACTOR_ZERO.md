# Reactor Zero

This independent implementation follows the [ReactorZero conventions](https://hanabi.wiki/en/conventions/ReactorZero) for No Variant. Use three to five seats for reactive games. Two seats are a stable-only extension. H-Group remains the default.

## Play online

Send these private messages to each bot before the game. Substitute the actual account name.

```text
/pm BirdOne /rz
/pm BirdOne /settings
/pm BirdOne /join
```

The bot confirms its mode. Use `/join PASSWORD` for a protected table. If the bot is already in the shared replay, send `/rz` and restart directly. Use `/hgroup` to switch back. Only authorized owners can change modes. The setting survives table restarts and resets to configuration on process restart. Select the same convention for everyone before playing.

For a persistent default set `HANABI_MODE=rz` in the private environment. Numbered overrides such as `HANABI_MODE1=rz` and `HANABI_MODE2=hgroup` take precedence. Set the correct mode before reconnecting to a running game. H-Group levels have no effect on Reactor Zero.

## What to expect

- [Table and signals](src/reactor-zero/table.js) track direct clues, public possibilities, locks, play and discard signals, and delayed plays. An ordinary chop starts at the leftmost unclued card. A stable clue goes to the next seat. Reveals take precedence over new color, rank and repeat clues. A lock clears discard signals.
- [Reactions](src/reactor-zero/reactions.js) use one-based positions from the left. Add all action slots modulo five with three players or modulo four with four or five players. A rank gives its own value and an even number of plays. Red, yellow, green, blue and purple give values one through five and an odd number of plays. The receiver can be targeted outside the touched cards.
- For example, in a three-player game a rank four clue to the third seat with a playable card in slot one calls for the second seat to play slot three. A blue clue in the same position calls for a discard from slot three. A computed discard of the receiver's last full-hand slot means lock.
- [Decision policy](src/reactor-zero/choose.js) evaluates each legal clue and checks the predicted actions against visible cards. Each account reconstructs its own signals from the event stream. Replay notes include `RZ play`, `RZ discard` and `RZ locked`. A reactive clue note marks a touched card and the acting player's own signal identifies the action slot.
- [Tests](test/reactor-zero.test.js) exercise slot arithmetic, parity, retargeting, reveals, errors, locks, delayed actions, redacted state and online mode selection.

## Discard decisions

The policy favors a new stable play over a reaction that only produces discards. It gives no extra discard credit for publicly known trash, a known same-hand duplicate or an existing discard signal. Without a play or a threatened next chop, an unlocked giver can discard from the left. Discard-only clues remain available for protection, locks, full tokens and hands without a chop.

[Game 2110717](https://hanab.live/replay/2110717) exercises the locked giver on turn 11, a stable play on turn 30 and ordinary discards on turns 36 and 39. Each test uses the original history up to the decision.

A reaction with exactly one play and one discard ranks below a normal discard if the discarded card is still useful and the giver sees no spare. A protective lock outranks that reaction. Dead cards and visible duplicates keep their usual value.

In [game 2110764](https://hanab.live/shared-replay/2110764#19), the giver now discards on turn 10 and clues both fives on turn 19. The reactions on turns 13 and 16 still work because the giver sees both blue threes and the yellow three is already played.

## Limitations

Only the standard deck is supported. Special suits, six players, optional lies and desperation conventions are outside this implementation. Multi-step retargeting and deductions from another player's delayed action are approximate. The bot recognizes interruptions by a clue and failed reactions, but another player taking a different legal action may still be read as reacting. Positional discards are limited to three or more players at zero clues in the endgame. The policy has no exhaustive endgame search. If locked without a clue or safe action, it may have to risk a discard.

## Reproduce self-play

```sh
TRACE=1 npm run simulate -- 3 1 1000 rz
for n in 3 4 5; do node src/simulate.js "$n" 1000 0 rz; done
```

Standard deck, seeds 0–999 at each size. Three strikes count as zero. All seats use this implementation, so matching interpretations can conceal errors that appear with humans.

| Seats | Mean out of 25 | Perfect games | Three strikes |
| ---: | ---: | ---: | ---: |
| 3 | 24.033 | 461 | 0 |
| 4 | 24.065 | 470 | 0 |
| 5 | 23.878 | 320 | 0 |
