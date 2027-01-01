export type TeamColor = 'red' | 'blue' | 'yellow' | 'green';
export type BaseSide = 'N' | 'S' | 'W' | 'E';
export type Direction = 'N' | 'E' | 'S' | 'W';
export type RotationAngle = 0 | 90 | 180 | 270;

export type HeroRole = 'wizard' | 'warrior' | 'rogue';
export type UnitKind = HeroRole | 'goblin' | 'rat';

export type CellType =
  | 'empty'
  | 'empty_skulls'
  | 'walls'
  | 'boulder'
  | 'ice'
  | 'trolls'
  | 'trial_a'
  | 'trial_b'
  | 'trial_lava'
  | 'door'
  | 'runes'
  | 'wine'
  | 'crystal'
  | 'bridge_broken'
  | 'portal'
  | 'sign_1'
  | 'sign_2'
  | 'sign_3'
  | 'time_good'
  | 'time_bad'
  | 'control'
  | 'bridge'
  | 'ghost'
  | 'fire_elemental'
  | 'dragon_lair'
  | 'goblin'
  | 'horse'
  | 'cart'
  | 'tent'
  | 'devil'
  | 'art_map'
  | 'art_crown'
  | 'art_tapok'
  | 'art_hourglass'
  | 'art_chest'
  | 'art_potion'
  | 'art_ratstaff'
  | 'art_armor'
  | 'art_medusa'
  | 'art_poison'
  | 'art_save'
  | 'art_cloak'
  | 'art_bag'
  | 'art_book';

export type ArtifactType =
  | 'art_map'
  | 'art_crown'
  | 'art_tapok'
  | 'art_hourglass'
  | 'art_chest'
  | 'art_potion'
  | 'art_ratstaff'
  | 'art_armor'
  | 'art_medusa'
  | 'art_poison'
  | 'art_save'
  | 'art_cloak'
  | 'art_bag'
  | 'art_book'
  | 'dragon_heart';

export interface Pos {
  r: number; // 0..10 inside board; -1 for N base; 11 for S base
  c: number; // 0..10 inside board; -1 for W base; 11 for E base
}

export interface ArtifactInstance {
  id: string;
  type: ArtifactType;
  activatedByUnitId: string | null;
  activatedByPlayerId: string | null;
  activatedReady: boolean; // false on the turn it was activated, true from next turn
  activationTurnsLeft: number; // max 3 turns once activated
  consumed: boolean; // if used or fed to goblin
  deliveredToPlayerId: string | null;
}

export interface CellState {
  id: string;
  r: number;
  c: number;
  type: CellType;
  isGold: boolean;
  revealed: boolean;
  rotation: RotationAngle;
  artifacts: ArtifactInstance[];
  monsterHp: number | null; // for ghost (2), fire_elemental (3)
  monsterMaxHp: number | null;
  devilUsed?: boolean;
  crystalUsed?: boolean;
  goblinHired?: boolean;
  justFlippedAt?: number;
}

export interface UnitState {
  id: string;
  kind: UnitKind;
  playerId: string;
  name: string;
  pos: Pos;
  hp: number;
  maxHp: number;
  alive: boolean; // false only if soul sold to devil or rat expired
  soulSold: boolean;
  armorEquipped: boolean;
  items: ArtifactInstance[];
  // Active status effects
  trialProgress: number; // 0 = not on trial, 1..max = current Roman numeral
  wallsWarning: boolean; // must leave next turn or sent to base
  runesTurns: number; // >1 turn -> return to base with artifacts
  wineSkip: number; // cannot move next turn
  doorTurnsLeft: number; // >0 means unlocking locked door
  doorKeyPos: Pos | null; // cell where door progress started
  petrifiedTurns: number; // Medusa: cannot move for 3 opponent turns
  poisonedByPlayerId: string | null; // Poison staff owner can trigger 1 dmg anytime
  cloakTurns: number; // Invisible for 5 turns
  savePos: Pos | null;
  saveTurnsLeft: number; // 4 turns -> teleport back
  bookDamageTurns: number; // 2 dmg for 2 turns
  bookSpeedTurns: number; // +1 speed for 3 turns
  ratTurnsLeft: number; // for summoned rat only
  ridingHorse: boolean;
}

export interface DragonState {
  spawned: boolean;
  alive: boolean;
  pos: Pos;
  lairPos: Pos;
  hp: number;
  maxHp: number;
  engagedPlayerId: string | null;
  controllerIndex: number; // cycles through opponents
}

export interface HorseState {
  discovered: boolean;
  pos: Pos;
  hasCart: boolean;
  cartDiscovered: boolean;
  cartPos: Pos | null;
  riderIds: string[]; // up to 1 without cart, up to 2 with cart
  storedItemIds: string[]; // up to 1 without cart, up to 2 with cart (if 1 rider)
}

export interface GoblinNeutralState {
  discovered: boolean;
  hiredByPlayerId: string | null;
  pos: Pos;
}

export interface PlayerState {
  id: string;
  name: string;
  color: TeamColor;
  baseSide: BaseSide;
  deliveredArtifacts: ArtifactInstance[];
  devilBonusPoints: number;
  skipNextTurn: boolean;
  crystalActive: boolean; // controls neighbor right's heroes, no artifact activation
  controlledOwnerId: string | null; // whose heroes this player is controlling this turn
  surrendered: boolean;
  activatedArtifactThisTurn: boolean;
}

export interface LogEntry {
  id: string;
  turn: number;
  text: string;
  color?: TeamColor | 'neutral';
  timestamp: number;
}

export type PendingChoice =
  | {
      kind: 'boulder' | 'sign';
      unitId: string;
      cellPos: Pos;
      options: Pos[];
      title: string;
      description: string;
    }
  | {
      kind: 'portal';
      unitId: string;
      fromPos: Pos;
      options: Pos[];
      title: string;
      description: string;
    }
  | {
      kind: 'control_swap';
      unitId: string;
      firstPos: Pos | null;
      validPositions: Pos[];
      title: string;
      description: string;
    }
  | {
      kind: 'map_reveal';
      unitId: string;
      artifactId: string;
      remaining: number;
      revealedIds: string[];
      title: string;
      description: string;
    }
  | {
      kind: 'crown_mode';
      unitId: string;
      artifactId: string;
      title: string;
      description: string;
    }
  | {
      kind: 'crown_move_select';
      unitId: string;
      artifactId: string;
      selectedTargetUnitId: string | null;
      title: string;
      description: string;
    }
  | {
      kind: 'crown_enemy_artifact';
      unitId: string;
      artifactId: string;
      title: string;
      description: string;
    }
  | {
      kind: 'medusa_target';
      unitId: string;
      artifactId: string;
      targetUnitIds: string[];
      title: string;
      description: string;
    }
  | {
      kind: 'poison_target';
      unitId: string;
      artifactId: string;
      targetUnitIds: string[];
      title: string;
      description: string;
    }
  | {
      kind: 'chest_target';
      unitId: string;
      artifactId: string;
      targetUnitIds: string[];
      title: string;
      description: string;
    }
  | {
      kind: 'book_teleport';
      unitId: string;
      artifactId: string;
      options: Pos[];
      title: string;
      description: string;
    }
  | {
      kind: 'save_place';
      unitId: string;
      artifactId: string;
      options: Pos[];
      title: string;
      description: string;
    }
  | {
      kind: 'tapok_trolls';
      unitId: string;
      artifactId: string;
      options: Pos[];
      title: string;
      description: string;
    }
  | {
      kind: 'goblin_hire';
      unitId: string;
      artifactOptions: { ownerUnitId: string; artifact: ArtifactInstance }[];
      title: string;
      description: string;
    }
  | {
      kind: 'pickup_item';
      unitId: string;
      cellPos: Pos;
      items: ArtifactInstance[];
      title: string;
      description: string;
    };

export type GamePhase =
  | 'PLAYING'
  | 'DRAGON_TURN'
  | 'GAME_OVER';

export interface ActiveTurnState {
  playerIndex: number;
  selectedUnitId: string | null;
  lockedUnitId: string | null; // once a hero moves this turn, cannot switch hero
  movesRemaining: number;
  hasActed: boolean; // moved or attacked
  isBonusTurn: boolean; // from time_good or hourglass
  isRatTurn: boolean; // extra turn for summoned rat
  pendingRatTurn: boolean; // after main turn, rat takes turn
  pendingExtraTurnUnitId: string | null; // from time_good
  attackUsed: boolean;
  lastStepFrom: Pos | null; // for ice bounce direction
  prevPosBeforeMove: Record<string, Pos>;
  dragonTriggerPlayerId: string | null;
  dragonControllerPlayerId: string | null;
  dragonActionDone: boolean;
  dragonMoveDone?: boolean;
  dragonAttackDone?: boolean;
  minibossHitKeys?: string[];
  lastDiceRoll: number | null;
  crystalQueue?: { actorPlayerId: string; targetOwnerId: string }[];
  crystalResume?: {
    triggerPlayerIndex: number;
    triggerUnitId: string;
    movesRemaining: number;
  } | null;
  crownReturn?: {
    ownerUnitId: string;
    movesRemaining: number;
    hasActed: boolean;
    attackUsed: boolean;
    lockedUnitId: string | null;
    controlledUnitId: string;
  } | null;
}

export interface FxEvent {
  id: string;
  kind: 'hit' | 'flip' | 'portal' | 'slide' | 'magic' | 'pickup' | 'death' | 'dice';
  pos?: Pos;
  value?: string;
  /** Дальняя атака: откуда летит снаряд и какого вида */
  from?: Pos;
  style?: 'magic' | 'fire' | 'wind';
}

export interface GameSnapshot {
  label: string;
  turnNumber: number;
  actingPlayerId: string;
  serializedState: string;
}

export interface PlayerSetupConfig {
  name: string;
  color: TeamColor;
}

export interface MatchHistoryRecord {
  id: string;
  dateIso: string;
  playerCount: number;
  winnerName: string;
  winnerColor: TeamColor;
  winnerScore: number;
  surrendered?: boolean;
  mutualEnd?: boolean;
  scores: { name: string; color: TeamColor; score: number; uniqueArtifacts: number }[];
}

export interface GameSettings {
  soundEnabled: boolean;
  animationsEnabled: boolean;
  darkTheme: boolean;
  largeMode: boolean;
}

export interface GameState {
  id: string;
  createdAt: string;
  turnNumber: number;
  phase: GamePhase;
  players: PlayerState[];
  grid: CellState[][]; // 11x11
  spareEmptyLeft: number;
  spareBrokenBridgeLeft: number;
  units: UnitState[];
  dragon: DragonState;
  horse: HorseState;
  goblinNeutral: GoblinNeutralState;
  turn: ActiveTurnState;
  pendingChoice: PendingChoice | null;
  log: LogEntry[];
  undoStack: GameSnapshot[]; // last 4 turns
  opponentLastTurnSnapshot: { playerId: string; serializedState: string } | null;
  endReason: 'victory' | 'mutual' | 'surrender' | null;
  winnerIds: string[];
  tieBreakNote: string | null;
  lastFx: FxEvent | null;
  /** Бета-режим: все герои и дракон могут ходить по диагонали */
  diagonalBeta?: boolean;
  nextIdCounter: number;
}
