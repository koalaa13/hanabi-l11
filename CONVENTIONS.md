# Convention coverage

The references below describe the community agreements. This project implements its own heuristics for standard suits. Each row lists behavior in the engine and boundaries worth testing before relying on it in a game.

| Level | Behavior | Limitations |
| --- | --- | --- |
| [1](https://hanabi.github.io/level-1) | Chop, clue focus, early game, playable and critical cards, two and five saves, visible duplicates, prompts and finesses | Good Touch tracks separately clued identities and cards first touched together in the local hand. A single active inference can cover a visible duplicate. These deductions are tentative. Ones are tracked separately for critical saves. Some duplicate exceptions remain ambiguous. |
| [2](https://hanabi.github.io/level-2) | Multi-step prompt and finesse paths, reverse and self connections, five stalls | A direct color focus can be revised when the original blind slot connects later in the same round. Longer competing sequences may be missed. |
| [3](https://hanabi.github.io/level-3) | Starting, fresh and chop-focused ones, correction of contradicted guesses, sarcastic discards | An unchanged repeat clue does not reliably fix an inference. |
| [4](https://hanabi.github.io/level-4) | Trash, five and order chop moves | Trash chop moves score extra protection by card value and skip visible duplicates. The forecast is local. |
| [5](https://hanabi.github.io/level-5) | Hidden and layered paths, queued slots and ambiguous connections after a pass | Clandestine layers and duplicates across several pending clues can be misread. No exhaustive history search. |
| [6](https://hanabi.github.io/level-6) | Tempo, fill-ins and single-card tempo chop moves | Value and focus shifting are approximate. |
| [7](https://hanabi.github.io/level-7) | Scream, shout, forced clue and generation | The emergency forecast checks visible duplicates and looks ahead two seats. |
| [8](https://hanabi.github.io/level-8) | Pace, disabling chop moves, slot signals, positional misplays, distribution and burning | No exhaustive endgame solver. Multiple eligible slots can be ambiguous. |
| [9](https://hanabi.github.io/level-9) | Early, double-discard, locked and full-token stalls, anxiety play | The full stall priority table and permission-to-discard exceptions are not enforced. |
| [10](https://hanabi.github.io/level-10) | Gentleman and baton transfers, layered transfers, duplicate and certain discards | Combined sarcastic and certain finesses are handled by separate rules. Ambiguous transfers may fail. |
| [11](https://hanabi.github.io/level-11) | Immediate bluff seat, rank self-bluffs, connecting and disconnected plays, visible clued bridges, prompt and queue restrictions | Bluff versus layered finesse is heuristic. Multiple plausible bridge positions and deferred plays can desynchronize seats. |

## Checking a convention

Run `node --test test/conventions.test.js` for focused examples. Hands in test fixtures are newest first. The dash denotes a card concealed from the observer. Test giver, intervening player and receiver separately when adding a signal.

Run `node --test test/client.test.js` for account isolation, transport, replay reconstruction and full games. A reconstructed player must choose the same action as a continuously connected player given the same visible history.
