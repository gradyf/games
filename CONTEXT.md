# Songbird in the Shadows

A browser-based idle tower defense roguelite: a single Tower in a small corner of a living war defends against Waves of Enemies, and progress earned in each Run makes the next one go further.

## Language

### Runs and progression

**Run**:
One attempt, starting from scratch, that ends in a win or a loss. Everything bought or earned inside a Run is lost when it ends, except Meta-progression.
_Avoid_: Game, session, round

**Meta-progression**:
The permanent progress that persists between Runs and makes each new Run stronger.
_Avoid_: Prestige, persistent upgrades (as the umbrella term)

**Essence**:
The currency earned from cleared Waves and won Runs, spent on Meta-progression. Never lost.
_Avoid_: Gems, souls, points

**Tier**:
A difficulty rung. Winning a Run on a Tier unlocks the next one; higher Tiers have stronger Enemies and introduce new Enemy types.
_Avoid_: Level, stage, difficulty

**Mutator**:
An optional rule change the player switches on before a Run in exchange for a multiplier on the Essence it earns.
_Avoid_: Modifier, challenge, curse

**Unfolding**:
The way the game reveals its systems one at a time as the player progresses, so the game itself grows rather than starting with everything visible.
_Avoid_: Tutorial, feature unlocks

### Cards

**Card**:
A permanent unlock bought with Essence that can be offered in a Draft. Every Card is one of the Card kinds below.
_Avoid_: Perk, relic, upgrade

**Collection**:
Every Card the player owns.

**Deck**:
The Cards a Draft can draw from. At first the Deck is the whole Collection; once deck building is revealed, the Deck is a size-limited selection the player makes from the Collection before each Run.

**Card kinds**:
An **Effect** changes how the Tower fights for the rest of the Run; an **Ability** Card gives the Tower an Ability; a **Boost** strengthens a stat for the Run, more than a Shop purchase; a **Consumable** is a single-use item the player holds and uses like a Potion; a Draft can offer it again, and each pick adds one more.

### Inside a Run

**Draft**:
A moment in a Run where three Cards are drawn at random from the player's Deck and the player keeps one for the rest of that Run.
_Avoid_: Card pick, reward choice

**Shop**:
Where the player spends Gold during a Run on repeatable Tower stat increases (damage, Boss bonus, attack speed, range, health, regeneration) and Potions. Always the same options; purchases last only for that Run.
_Avoid_: Store, market

**Potion**:
A Consumable sold in the Shop for Gold that heals the Tower when used. Each one costs more than the last within a Run.
_Avoid_: Heal item

**Gold**:
The currency earned by killing Enemies and spent in the Shop. Lost when the Run ends.
_Avoid_: Coins, cash, money

### Battlefield

**Tower**:
The single structure the player defends, at the centre of the battlefield. It attacks Enemies automatically; losing it ends the Run.
_Avoid_: Base, turret, core

**Ability**:
An action the Tower performs on a cooldown, such as a bomb or a freeze. The player triggers it, or switches it to fire on its own.
_Avoid_: Skill, spell, power

**Targeting Priority**:
The player's setting for which Enemy the Tower attacks first: nearest, strongest or fastest.

**Enemy**:
A hostile unit that approaches the Tower from any direction. Damage it does to the Tower persists for the rest of the Run unless healed.
_Avoid_: Mob, creep, monster

**Wave**:
A group of Enemies sent at the Tower together. A Run is a fixed sequence of Waves.
_Avoid_: Round, level

**Boss Wave**:
The final Wave of a Run, led by one much stronger Enemy. Clearing it wins the Run.

### Automation and Adaptation

**Directive**:
A player-written rule of the form "if [condition] then [action]" that plays part of the game for them, such as casting Abilities, using Consumables, buying in the Shop, picking in Drafts, setting Targeting Priority or restarting Runs. Directives form an ordered list, checked from top to bottom.
_Avoid_: Script, macro, gambit, auto-pick

**Adaptation**:
A visible change in the Enemies, expressed as new Traits, that counters how the player has been winning. Adaptation and Directives push against each other: the Enemies adapt, the player rewrites Directives, the Enemies adapt again. It unfolds with the first won Run. Within a Run, Enemies adapt every four Waves to the player's dominant approach over those Waves, and their Traits reset when the Run ends.
_Avoid_: Counter, evolution

### The living war

**Army**:
A faction of Enemies with its own members, Champions and Traits. Armies grow stronger, compete with each other and fight each other in real time, independent of the player, while also having reasons to attack the Tower.
_Avoid_: Faction, team, horde

**Champion**:
An individual Enemy that has been promoted within its Army. It has a name, its own Traits and a memory of its encounters with the Tower, and it persists across Runs.
_Avoid_: Nemesis, boss, elite, captain

**Trait**:
A quality gained through Adaptation, held by an Army as a whole or by a single Champion, such as being shielded against piercing shots. Traits can compound during a Run.
_Avoid_: Mutation, buff, skill

**Chronicle**:
The record of what has happened in the living war, such as promotions, challenges, rebellions and battles between Armies, shown to the player as news.
_Avoid_: Log, history, feed
