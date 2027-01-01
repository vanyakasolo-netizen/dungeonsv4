import {
  ARTIFACT_CATALOG,
  BASE_SIDES_BY_COUNT,
  buildBlackDeck,
  buildGoldDeck,
  CELL_CATALOG,
  DIR_DELTA,
  oppositeDirection,
  ROLE_META,
  rotateDirection,
  TEAM_META,
} from './catalog';
import { randomRotation, rollD6, shuffleCrypto } from './crypto';
import {
  ArtifactInstance,
  ArtifactType,
  BaseSide,
  CellState,
  Direction,
  GameSnapshot,
  GameState,
  HeroRole,
  MatchHistoryRecord,
  PlayerSetupConfig,
  PlayerState,
  Pos,
  TeamColor,
  UnitState,
} from './types';

export const BOARD_SIZE = 11;

export function cloneState<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function nextId(state: GameState, prefix: string): string {
  state.nextIdCounter += 1;
  return `${prefix}_${state.nextIdCounter}`;
}

function addLog(state: GameState, text: string, color?: TeamColor | 'neutral') {
  state.log.unshift({
    id: nextId(state, 'log'),
    turn: state.turnNumber,
    text,
    color: color ?? 'neutral',
    timestamp: Date.now(),
  });
  if (state.log.length > 80) state.log.length = 80;
}

type FxExtra = { from?: Pos; style?: 'magic' | 'fire' | 'wind' };

function setFx(state: GameState, kind: NonNullable<GameState['lastFx']>['kind'], pos?: Pos, value?: string, extra?: FxExtra) {
  state.lastFx = {
    id: nextId(state, 'fx'),
    kind,
    pos,
    value,
    from: extra?.from ? { ...extra.from } : undefined,
    style: extra?.style,
  };
}

export function isSamePos(a: Pos, b: Pos): boolean {
  return a.r === b.r && a.c === b.c;
}

export function isInsideBoard(pos: Pos): boolean {
  return pos.r >= 0 && pos.r < BOARD_SIZE && pos.c >= 0 && pos.c < BOARD_SIZE;
}

export function getBaseCells(side: BaseSide): Pos[] {
  const cells: Pos[] = [];
  if (side === 'N') {
    for (let c = 3; c <= 7; c++) cells.push({ r: -1, c });
  } else if (side === 'S') {
    for (let c = 3; c <= 7; c++) cells.push({ r: 11, c });
  } else if (side === 'W') {
    for (let r = 3; r <= 7; r++) cells.push({ r, c: -1 });
  } else if (side === 'E') {
    for (let r = 3; r <= 7; r++) cells.push({ r, c: 11 });
  }
  return cells;
}

export function getBaseOwnerAt(state: GameState, pos: Pos): PlayerState | null {
  for (const p of state.players) {
    if (getBaseCells(p.baseSide).some((b) => isSamePos(b, pos))) {
      return p;
    }
  }
  return null;
}

export function isOnAnyBase(state: GameState, pos: Pos): boolean {
  return getBaseOwnerAt(state, pos) !== null;
}

export function isOnOwnBase(state: GameState, unit: UnitState): boolean {
  const owner = getBaseOwnerAt(state, unit.pos);
  return owner !== null && owner.id === unit.playerId;
}

export function isUnitInTent(state: GameState, unit: UnitState): boolean {
  if (!isInsideBoard(unit.pos)) return false;
  const cell = state.grid[unit.pos.r][unit.pos.c];
  return cell.revealed && cell.type === 'tent';
}

export function getDirectionBetween(from: Pos, to: Pos): Direction | null {
  const dr = to.r - from.r;
  const dc = to.c - from.c;
  if (dr === -1 && dc === 0) return 'N';
  if (dr === 1 && dc === 0) return 'S';
  if (dr === 0 && dc === 1) return 'E';
  if (dr === 0 && dc === -1) return 'W';
  return null;
}

export function getStepPos(from: Pos, dir: Direction): Pos {
  return { r: from.r + DIR_DELTA[dir].dr, c: from.c + DIR_DELTA[dir].dc };
}

export function isValidCoordForPlayer(state: GameState, pos: Pos, allowAnyBase = false): boolean {
  if (isInsideBoard(pos)) return true;
  if (allowAnyBase) return isOnAnyBase(state, pos);
  return isOnAnyBase(state, pos);
}

export function getUnit(state: GameState, unitId: string | null): UnitState | null {
  if (!unitId) return null;
  return state.units.find((u) => u.id === unitId && u.alive) ?? null;
}

export function getPlayer(state: GameState, playerId: string | null): PlayerState | null {
  if (!playerId) return null;
  return state.players.find((p) => p.id === playerId) ?? null;
}

export function getCurrentPlayer(state: GameState): PlayerState {
  return state.players[state.turn.playerIndex];
}

export function getControlledPlayerId(state: GameState): string {
  const cur = getCurrentPlayer(state);
  if (cur.crystalActive && cur.controlledOwnerId) {
    return cur.controlledOwnerId;
  }
  return cur.id;
}

export function hasBag(unit: UnitState): boolean {
  return unit.items.some((i) => i.type === 'art_bag' && !i.consumed);
}

export function getCarryLimit(unit: UnitState): number {
  return hasBag(unit) ? 99 : 1;
}

export function getHeroSpeed(state: GameState, unit: UnitState): number {
  let spd = ROLE_META[unit.kind].speed;
  if (unit.ridingHorse && state.horse.discovered) spd += 1;
  if (unit.bookSpeedTurns > 0) spd += 1;
  return spd;
}

export function getActiveTapok(unit: UnitState): ArtifactInstance | null {
  return (
    unit.items.find((i) => i.type === 'art_tapok' && !i.consumed && i.activatedReady && i.activationTurnsLeft > 0) ??
    null
  );
}

export function getUnitDamage(unit: UnitState): number {
  if (unit.kind === 'rat') return 0;
  if (unit.bookDamageTurns > 0) return 2;
  if (unit.kind !== 'wizard' && getActiveTapok(unit)) return 2;
  return 1;
}

function getBlockedSides(cell: CellState): Direction[] {
  if (!cell.revealed) return [];
  const meta = CELL_CATALOG[cell.type];
  if (!meta.blockedSidesBase) return [];
  return meta.blockedSidesBase.map((d) => rotateDirection(d, cell.rotation));
}

function getDoorSides(cell: CellState): Direction[] {
  if (!cell.revealed) return [];
  const meta = CELL_CATALOG[cell.type];
  if (!meta.doorSidesBase) return [];
  return meta.doorSidesBase.map((d) => rotateDirection(d, cell.rotation));
}

export function getArrowDirections(cell: CellState): Direction[] {
  if (!cell.revealed) return [];
  const meta = CELL_CATALOG[cell.type];
  if (!meta.arrowDirsBase) return [];
  return meta.arrowDirsBase.map((d) => rotateDirection(d, cell.rotation));
}

function isEdgeBlockedByTrolls(state: GameState, from: Pos, to: Pos, unit?: UnitState): boolean {
  const dir = getDirectionBetween(from, to);
  if (!dir) return false;
  if (unit && (unit.cloakTurns > 0 || unit.kind === 'rat')) return false;
  if (isInsideBoard(from)) {
    const fc = state.grid[from.r][from.c];
    if (getBlockedSides(fc).includes(dir)) return true;
  }
  if (isInsideBoard(to)) {
    const tc = state.grid[to.r][to.c];
    if (getBlockedSides(tc).includes(oppositeDirection(dir))) return true;
  }
  return false;
}

function isEdgeBlockedByDoor(state: GameState, from: Pos, to: Pos, unit?: UnitState): boolean {
  const dir = getDirectionBetween(from, to);
  if (!dir) return false;
  if (unit && unit.kind === 'rat') return false;
  if (isInsideBoard(from)) {
    const fc = state.grid[from.r][from.c];
    if (fc.revealed && fc.type === 'door' && getDoorSides(fc).includes(dir)) {
      if (unit && unit.doorTurnsLeft === 0 && unit.doorKeyPos && isSamePos(unit.doorKeyPos, from)) {
        return false; // unlocked!
      }
      return true;
    }
  }
  if (isInsideBoard(to)) {
    const tc = state.grid[to.r][to.c];
    if (tc.revealed && tc.type === 'door' && getDoorSides(tc).includes(oppositeDirection(dir))) {
      return true;
    }
  }
  return false;
}

export function isCellPassableBase(state: GameState, pos: Pos, unit?: UnitState): boolean {
  if (isInsideBoard(pos)) {
    const cell = state.grid[pos.r][pos.c];
    if (cell.revealed && cell.type === 'bridge_broken' && unit?.kind !== 'rat') return false;
    // Closed tile cannot be opened while riding horse
    if (!cell.revealed && unit && unit.ridingHorse) return false;
    // Horse cannot enter trial cells
    if (
      cell.revealed &&
      unit &&
      unit.ridingHorse &&
      (cell.type === 'trial_a' || cell.type === 'trial_b' || cell.type === 'trial_lava')
    ) {
      return false;
    }
    return true;
  }
  // Base cells: only own base can be entered by hero (cannot attack hero on base)
  const owner = getBaseOwnerAt(state, pos);
  if (!owner) return false;
  if (!unit) return false;
  return owner.id === unit.playerId;
}

function serializeSnapshotState(state: GameState): string {
  const copy = cloneState(state);
  copy.undoStack = [];
  // Без вложенных снимков: иначе каждый ход строка раздувается (JSON внутри JSON)
  copy.opponentLastTurnSnapshot = null;
  return JSON.stringify(copy);
}

export function pushUndoSnapshot(state: GameState, label: string, actingPlayerId: string) {
  const snap: GameSnapshot = {
    label,
    turnNumber: state.turnNumber,
    actingPlayerId,
    serializedState: serializeSnapshotState(state),
  };
  state.undoStack.push(snap);
  if (state.undoStack.length > 4) {
    state.undoStack.shift();
  }
}

export function createNewGame(configs: PlayerSetupConfig[], opts?: { diagonalBeta?: boolean }): GameState {
  let idCounter = 1;
  const uid = (p: string) => `${p}_${idCounter++}`;

  const goldDeck = shuffleCrypto(buildGoldDeck());
  const blackDeck = shuffleCrypto(buildBlackDeck());

  let gi = 0;
  let bi = 0;
  const grid: CellState[][] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    const row: CellState[] = [];
    for (let c = 0; c < BOARD_SIZE; c++) {
      const isGold = r >= 4 && r <= 6 && c >= 4 && c <= 6;
      const type = isGold ? goldDeck[gi++] : blackDeck[bi++];
      row.push({
        id: uid('cell'),
        r,
        c,
        type,
        isGold,
        revealed: false,
        rotation: 0,
        artifacts: [],
        monsterHp: null,
        monsterMaxHp: null,
      });
    }
    grid.push(row);
  }

  const sides = BASE_SIDES_BY_COUNT[configs.length] || ['N', 'S'];
  const players: PlayerState[] = configs.map((cfg, idx) => ({
    id: uid('player'),
    name: cfg.name.trim() || TEAM_META[cfg.color].name,
    color: cfg.color,
    baseSide: sides[idx],
    deliveredArtifacts: [],
    devilBonusPoints: 0,
    skipNextTurn: false,
    crystalActive: false,
    controlledOwnerId: null,
    surrendered: false,
    activatedArtifactThisTurn: false,
  }));

  const units: UnitState[] = [];
  const roles: HeroRole[] = ['wizard', 'warrior', 'rogue'];
  for (const player of players) {
    const baseCells = getBaseCells(player.baseSide);
    roles.forEach((role, rIdx) => {
      const meta = ROLE_META[role];
      units.push({
        id: uid('unit'),
        kind: role,
        playerId: player.id,
        name: `${TEAM_META[player.color].name} ${meta.name.toLowerCase()}`,
        pos: baseCells[rIdx + 1], // center 3 of 5 base cells
        hp: meta.hp,
        maxHp: meta.hp,
        alive: true,
        soulSold: false,
        armorEquipped: false,
        items: [],
        trialProgress: 0,
        wallsWarning: false,
        runesTurns: 0,
        wineSkip: 0,
        doorTurnsLeft: 0,
        doorKeyPos: null,
        petrifiedTurns: 0,
        poisonedByPlayerId: null,
        cloakTurns: 0,
        savePos: null,
        saveTurnsLeft: 0,
        bookDamageTurns: 0,
        bookSpeedTurns: 0,
        ratTurnsLeft: 0,
        ridingHorse: false,
      });
    });
  }

  // Pick first player via fair 1d6 rolls
  const initRolls = players.map((p) => ({ id: p.id, name: p.name, color: p.color, roll: rollD6() }));
  let maxRoll = Math.max(...initRolls.map((x) => x.roll));
  let candidates = initRolls.filter((x) => x.roll === maxRoll);
  while (candidates.length > 1) {
    for (const c of candidates) c.roll = rollD6();
    maxRoll = Math.max(...candidates.map((x) => x.roll));
    candidates = candidates.filter((x) => x.roll === maxRoll);
  }
  const starterIdx = players.findIndex((p) => p.id === candidates[0].id);

  // Find dragon lair coord (hidden until revealed)
  let lairPos: Pos = { r: 5, c: 5 };
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (grid[r][c].type === 'dragon_lair') lairPos = { r, c };
    }
  }

  const state: GameState = {
    id: uid('game'),
    createdAt: new Date().toISOString(),
    turnNumber: 1,
    phase: 'PLAYING',
    players,
    grid,
    spareEmptyLeft: 4,
    spareBrokenBridgeLeft: 1,
    units,
    dragon: {
      spawned: false,
      alive: true,
      pos: { ...lairPos },
      lairPos: { ...lairPos },
      hp: 4,
      maxHp: 4,
      engagedPlayerId: null,
      controllerIndex: 0,
    },
    horse: {
      discovered: false,
      pos: { r: -9, c: -9 },
      hasCart: false,
      cartDiscovered: false,
      cartPos: null,
      riderIds: [],
      storedItemIds: [],
    },
    goblinNeutral: {
      discovered: false,
      hiredByPlayerId: null,
      pos: { r: -9, c: -9 },
    },
    turn: {
      playerIndex: starterIdx >= 0 ? starterIdx : 0,
      selectedUnitId: null,
      lockedUnitId: null,
      movesRemaining: 1,
      hasActed: false,
      isBonusTurn: false,
      isRatTurn: false,
      pendingRatTurn: false,
      pendingExtraTurnUnitId: null,
      attackUsed: false,
      lastStepFrom: null,
      prevPosBeforeMove: {},
      dragonTriggerPlayerId: null,
      dragonControllerPlayerId: null,
      dragonActionDone: false,
      lastDiceRoll: maxRoll,
    },
    pendingChoice: null,
    diagonalBeta: Boolean(opts?.diagonalBeta),
    log: [],
    undoStack: [],
    opponentLastTurnSnapshot: null,
    endReason: null,
    winnerIds: [],
    tieBreakNote: null,
    lastFx: null,
    nextIdCounter: idCounter,
  };

  addLog(
    state,
    `Новая партия! Броски очереди: ${initRolls.map((r) => `${r.name}: ${r.roll}`).join(', ')}. Первым ходит ${players[state.turn.playerIndex].name}.`,
    players[state.turn.playerIndex].color
  );

  return state;
}

export function getLegalStepTargets(state: GameState, unit: UnitState): Pos[] {
  if (!unit.alive || unit.petrifiedTurns > 0 || unit.wineSkip > 0) return [];
  if (state.turn.movesRemaining <= 0) return [];

  // If unit is on a trial cell and hasn't finished Roman numerals, it stays on the cell to progress!
  if (isInsideBoard(unit.pos)) {
    const curCell = state.grid[unit.pos.r][unit.pos.c];
    const trialMax = CELL_CATALOG[curCell.type].trialSteps ?? 0;
    if (curCell.revealed && trialMax > 0 && unit.trialProgress > 0 && unit.trialProgress < trialMax) {
      return [{ ...unit.pos }]; // tap self to advance trial step!
    }
  }

  const dirs: Direction[] = ['N', 'E', 'S', 'W'];
  const out: Pos[] = [];
  const candidates: Pos[] = dirs.map((d) => getStepPos(unit.pos, d));
  if (state.diagonalBeta) {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) candidates.push({ r: unit.pos.r + dr, c: unit.pos.c + dc });
  }

  for (const to of candidates) {
    if (!isCellPassableBase(state, to, unit)) continue;
    if (isEdgeBlockedByTrolls(state, unit.pos, to, unit)) continue;
    if (isEdgeBlockedByDoor(state, unit.pos, to, unit)) continue;

    // Cannot enter cell with enemy hero inside a tent (unless cloaked? Rules say enemy cannot enter or attack tent)
    if (isInsideBoard(to)) {
      const targetCell = state.grid[to.r][to.c];
      const enemiesAtTo = state.units.filter(
        (u) => u.alive && u.playerId !== unit.playerId && isSamePos(u.pos, to)
      );
      if (enemiesAtTo.length > 0) {
        if (targetCell.revealed && targetCell.type === 'tent') continue;
        // Rat cannot fight
        if (unit.kind === 'rat' && unit.cloakTurns === 0) continue;
        // Wizard cannot melee attack (uses ranged attack instead of move)
        if (unit.kind === 'wizard' && unit.cloakTurns === 0) continue;
      }
      // Dragon occupies tile
      if (state.dragon.spawned && state.dragon.alive && isSamePos(state.dragon.pos, to)) {
        if (unit.kind === 'rat' || unit.kind === 'wizard') continue;
      }
    }

    out.push(to);
  }
  return out;
}

export function getWizardRangedTargets(state: GameState, wizard: UnitState): { pos: Pos; kind: 'unit' | 'monster' | 'dragon'; id: string; label: string }[] {
  if (wizard.kind !== 'wizard' || !wizard.alive || wizard.petrifiedTurns > 0 || wizard.wineSkip > 0) return [];
  if (state.turn.attackUsed) return [];
  // После шага на 1 клетку волшебник ещё может атаковать в тот же ход
  if (state.turn.hasActed && state.turn.lockedUnitId !== wizard.id) return [];
  if (state.turn.hasActed && state.turn.isRatTurn) return [];

  const targets: { pos: Pos; kind: 'unit' | 'monster' | 'dragon'; id: string; label: string }[] = [];
  const reachable = new Set<string>();

  const dirs: Direction[] = ['N', 'E', 'S', 'W'];
  // Check 1-step open cells (magic can go "around corner" through open tiles)
  const step1Open: Pos[] = [];
  for (const d of dirs) {
    const p1 = getStepPos(wizard.pos, d);
    if (!isInsideBoard(p1)) continue;
    const c1 = state.grid[p1.r][p1.c];
    if (!c1.revealed) continue;
    if (isEdgeBlockedByTrolls(state, wizard.pos, p1, wizard)) continue;
    step1Open.push(p1);
    reachable.add(`${p1.r},${p1.c}`);
    // Step 2: straight or corner (adjacent diagonal)
    for (const d2 of dirs) {
      const p2 = getStepPos(p1, d2);
      if (!isInsideBoard(p2) || isSamePos(p2, wizard.pos)) continue;
      const dist = Math.abs(p2.r - wizard.pos.r) + Math.abs(p2.c - wizard.pos.c);
      if (dist !== 2) continue;
      const c2 = state.grid[p2.r][p2.c];
      if (!c2.revealed) continue;
      if (isEdgeBlockedByTrolls(state, p1, p2, wizard)) continue;
      reachable.add(`${p2.r},${p2.c}`);
    }
  }

  for (const key of reachable) {
    const [r, c] = key.split(',').map(Number);
    const p = { r, c };
    const cell = state.grid[r][c];
    // Cannot attack hero inside a tent (but can shoot through it)
    const inTent = cell.revealed && cell.type === 'tent';

    if (!inTent) {
      for (const enemy of state.units) {
        if (!enemy.alive || enemy.playerId === wizard.playerId || enemy.cloakTurns > 0) continue;
        if (isOnAnyBase(state, enemy.pos)) continue;
        if (isSamePos(enemy.pos, p)) {
          targets.push({ pos: p, kind: 'unit', id: enemy.id, label: enemy.name });
        }
      }
    }

    if (cell.revealed && (cell.type === 'ghost' || cell.type === 'fire_elemental') && (cell.monsterHp ?? 0) > 0) {
      targets.push({ pos: p, kind: 'monster', id: cell.id, label: CELL_CATALOG[cell.type].name });
    }

    if (state.dragon.spawned && state.dragon.alive && isSamePos(state.dragon.pos, p)) {
      targets.push({ pos: p, kind: 'dragon', id: 'dragon', label: 'Дракон' });
    }
  }

  return targets;
}

export function getSameCellMeleeTargets(
  state: GameState,
  unit: UnitState
): { pos: Pos; kind: 'unit' | 'monster' | 'dragon'; id: string; label: string }[] {
  if (unit.kind !== 'warrior' && unit.kind !== 'rogue') return [];
  if (!unit.alive || unit.petrifiedTurns > 0 || unit.wineSkip > 0) return [];
  if (!isInsideBoard(unit.pos)) return [];
  if (unit.playerId !== getControlledPlayerId(state)) return [];
  if (state.turn.lockedUnitId && state.turn.lockedUnitId !== unit.id) return [];
  if (state.turn.attackUsed) return [];
  if (state.turn.hasActed && state.turn.movesRemaining <= 0) return [];

  const targets: { pos: Pos; kind: 'unit' | 'monster' | 'dragon'; id: string; label: string }[] = [];
  const p = unit.pos;
  const cell = state.grid[p.r][p.c];
  const inTent = cell.revealed && cell.type === 'tent';

  if (!inTent) {
    for (const enemy of state.units) {
      if (!enemy.alive || enemy.playerId === unit.playerId || enemy.cloakTurns > 0) continue;
      if (isOnAnyBase(state, enemy.pos)) continue;
      if (isSamePos(enemy.pos, p)) {
        targets.push({ pos: { ...p }, kind: 'unit', id: enemy.id, label: enemy.name });
      }
    }
  }

  if (cell.revealed && (cell.type === 'ghost' || cell.type === 'fire_elemental') && (cell.monsterHp ?? 0) > 0) {
    targets.push({ pos: { ...p }, kind: 'monster', id: cell.id, label: CELL_CATALOG[cell.type].name });
  }

  if (state.dragon.spawned && state.dragon.alive && isSamePos(state.dragon.pos, p)) {
    targets.push({ pos: { ...p }, kind: 'dragon', id: 'dragon', label: 'Дракон' });
  }

  return targets;
}

function findNearestSafeCellForDrop(state: GameState, from: Pos, preferred?: Pos | null): Pos | null {
  const isSafe = (p: Pos) => isInsideBoard(p) && state.grid[p.r][p.c].type !== 'bridge_broken';
  if (isSafe(from)) return from;
  if (preferred && isSafe(preferred)) return preferred;

  // BFS outward across the 11x11 board for the nearest non-lethal cell (prefer revealed first)
  const visited = new Set<string>([`${from.r},${from.c}`]);
  const queue: Pos[] = [from];
  let fallbackUnrevealed: Pos | null = null;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of ['N', 'E', 'S', 'W'] as Direction[]) {
      const next = getStepPos(cur, d);
      if (!isInsideBoard(next)) continue;
      const key = `${next.r},${next.c}`;
      if (visited.has(key)) continue;
      visited.add(key);
      if (isSafe(next)) {
        if (state.grid[next.r][next.c].revealed) return next;
        if (!fallbackUnrevealed) fallbackUnrevealed = next;
      }
      queue.push(next);
    }
  }
  return fallbackUnrevealed;
}

function sendUnitToBase(
  state: GameState,
  unit: UnitState,
  dropArtifacts: boolean,
  reason: string,
  safeDropHint?: Pos | null
) {
  const player = getPlayer(state, unit.playerId);
  if (!player) return;

  if (dropArtifacts && unit.items.length > 0 && isInsideBoard(unit.pos)) {
    const dropPos = findNearestSafeCellForDrop(state, unit.pos, safeDropHint);
    if (dropPos) {
      const cell = state.grid[dropPos.r][dropPos.c];
      for (const item of unit.items) {
        cell.artifacts.push(item);
      }
      const movedDrop = !isSamePos(dropPos, unit.pos);
      const whereNote = movedDrop ? ` на ближайшей безопасной клетке (${dropPos.c + 1}, ${dropPos.r + 1})` : '';
      addLog(
        state,
        `${unit.name} уронил(а) ${unit.items.map((i) => ARTIFACT_CATALOG[i.type].name).join(', ')}${whereNote}.`,
        player.color
      );
      unit.items = [];
    }
  }

  // Dismount horse if riding
  if (unit.ridingHorse) {
    unit.ridingHorse = false;
    state.horse.riderIds = state.horse.riderIds.filter((id) => id !== unit.id);
  }

  const baseCells = getBaseCells(player.baseSide);
  unit.pos = { ...baseCells[2] }; // center of base
  if (unit.armorEquipped) {
    // Броня одноразовая: после возвращения на базу герой теряет её бонус
    unit.armorEquipped = false;
    unit.maxHp = ROLE_META[unit.kind].hp;
  }
  unit.hp = unit.maxHp;
  unit.trialProgress = 0;
  unit.wallsWarning = false;
  unit.runesTurns = 0;
  unit.wineSkip = 0;
  unit.doorTurnsLeft = 0;
  unit.doorKeyPos = null;
  unit.poisonedByPlayerId = null;

  if (!dropArtifacts && unit.items.length > 0) {
    deliverItemsAtBase(state, unit, player);
  }

  setFx(state, 'death', unit.pos);
  addLog(state, `${unit.name} отправлен(а) на базу (${reason}). ХП восстановлено.`, player.color);
}

export function deliverItemsAtBase(state: GameState, unit: UnitState, player: PlayerState) {
  if (unit.items.length === 0) return;
  const keep: ArtifactInstance[] = [];
  for (const item of unit.items) {
    if (!item.consumed && !item.activatedByUnitId) {
      item.deliveredToPlayerId = player.id;
      player.deliveredArtifacts.push(item);
      addLog(state, `${unit.name} доставил(а) на базу «${ARTIFACT_CATALOG[item.type].name}» (+${ARTIFACT_CATALOG[item.type].vp} ПО)!`, player.color);
      setFx(state, 'pickup', unit.pos);
    } else if (!item.consumed) {
      // Activated but not used artifact can also be delivered? Rules say only unactivated give VP!
      keep.push(item);
    }
  }
  unit.items = keep;
}

function replaceCellWithEmpty(state: GameState, pos: Pos) {
  const cell = state.grid[pos.r][pos.c];
  cell.type = 'empty';
  cell.monsterHp = null;
  cell.monsterMaxHp = null;
  cell.revealed = true;
  if (state.spareEmptyLeft > 0) state.spareEmptyLeft -= 1;
}

function damageUnit(state: GameState, target: UnitState, amount: number, sourceLabel: string, fx?: FxExtra) {
  target.hp -= amount;
  const owner = getPlayer(state, target.playerId);
  setFx(state, 'hit', target.pos, `-${amount}`, fx);
  addLog(state, `${sourceLabel} наносит ${amount} урон: ${target.name} (ХП: ${Math.max(0, target.hp)}/${target.maxHp}).`, owner?.color ?? 'neutral');
  if (target.hp <= 0) {
    if (target.kind === 'rat') {
      target.alive = false;
      addLog(state, `Призванная крыса повержена!`, owner?.color ?? 'neutral');
    } else {
      sendUnitToBase(state, target, true, 'гибель в бою');
    }
  }
}

function flipCellIfClosed(state: GameState, pos: Pos, byLabel: string, byColor?: TeamColor): CellState {
  const cell = state.grid[pos.r][pos.c];
  if (cell.revealed) return cell;

  cell.revealed = true;
  cell.rotation = randomRotation();
  cell.justFlippedAt = Date.now();
  const meta = CELL_CATALOG[cell.type];

  setFx(state, 'flip', pos);
  addLog(state, `${byLabel} открыл(а) клетку: «${meta.name}» (${cell.rotation}°).`, byColor ?? 'neutral');

  if (meta.artifactType) {
    cell.artifacts.push({
      id: nextId(state, 'art'),
      type: meta.artifactType,
      activatedByUnitId: null,
      activatedByPlayerId: null,
      activatedReady: false,
      activationTurnsLeft: 0,
      consumed: false,
      deliveredToPlayerId: null,
    });
  }

  if (meta.monsterHp) {
    cell.monsterHp = meta.monsterHp;
    cell.monsterMaxHp = meta.monsterHp;
  }

  if (cell.type === 'dragon_lair' && !state.dragon.spawned) {
    state.dragon.spawned = true;
    state.dragon.alive = true;
    state.dragon.pos = { r: pos.r, c: pos.c };
    state.dragon.lairPos = { r: pos.r, c: pos.c };
    state.dragon.hp = 3;
    state.dragon.maxHp = 4;
    setFx(state, 'hit', pos, '-1');
    addLog(state, `Дракон пробудился! Открывший клетку сразу нанёс ему 1 урон: осталось 3 ХП из 4. Им управляют соперники.`, 'neutral');
  }

  if (cell.type === 'horse' && !state.horse.discovered) {
    state.horse.discovered = true;
    state.horse.pos = { r: pos.r, c: pos.c };
  }

  if (cell.type === 'cart' && !state.horse.cartDiscovered) {
    state.horse.cartDiscovered = true;
    state.horse.cartPos = { r: pos.r, c: pos.c };
  }

  if (cell.type === 'goblin' && !state.goblinNeutral.discovered) {
    state.goblinNeutral.discovered = true;
    state.goblinNeutral.pos = { r: pos.r, c: pos.c };
  }

  return cell;
}

function getOtherOpenFreePortals(state: GameState, fromPos: Pos, unit: UnitState): Pos[] {
  const portals: Pos[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = state.grid[r][c];
      if (!cell.revealed || cell.type !== 'portal') continue;
      if (isSamePos({ r, c }, fromPos)) continue;
      // Cannot teleport onto enemy hero or enemy goblin
      const occupiedByEnemy = state.units.some(
        (u) => u.alive && u.playerId !== unit.playerId && isSamePos(u.pos, { r, c })
      );
      if (!occupiedByEnemy) portals.push({ r, c });
    }
  }
  return portals;
}

/** Урон получают все враги, стоящие на клетке (если атакующий герой, то только чужие). */
function damageAllAt(state: GameState, pos: Pos, attackerPlayerId: string | null, amount: number, label: string, fx?: FxExtra) {
  const victims = state.units.filter(
    (u) => u.alive && isSamePos(u.pos, pos) && (attackerPlayerId === null || u.playerId !== attackerPlayerId)
  );
  for (const v of victims) damageUnit(state, v, amount, label, fx);
  return victims.length;
}

/** Герой, оказавшийся на клетке врага (скольжение, стрелка, камень), обязан нанести ему урон. */
function strikeEnemiesOnArrival(state: GameState, unit: UnitState) {
  if (!unit.alive || unit.kind === 'rat' || unit.cloakTurns > 0 || !isInsideBoard(unit.pos)) return;
  const cell = state.grid[unit.pos.r][unit.pos.c];
  if (cell.revealed && cell.type === 'tent') return;
  const enemies = state.units.filter((u) => u.alive && u.id !== unit.id && u.playerId !== unit.playerId && isSamePos(u.pos, unit.pos));
  if (enemies.length === 0) return;
  damageAllAt(state, unit.pos, unit.playerId, getUnitDamage(unit), unit.name);
  state.turn.attackUsed = true;
}

function resolveCellEffect(state: GameState, unit: UnitState, cameFrom: Pos | null, depth = 0, justFlipped = false) {
  if (depth > 14 || !unit.alive) return;
  if (!isInsideBoard(unit.pos)) {
    const owner = getBaseOwnerAt(state, unit.pos);
    if (owner && owner.id === unit.playerId) {
      deliverItemsAtBase(state, unit, owner);
      unit.hp = unit.maxHp;
      unit.poisonedByPlayerId = null;
      unit.trialProgress = 0;
      unit.wallsWarning = false;
      unit.runesTurns = 0;
      unit.doorTurnsLeft = 0;
      unit.doorKeyPos = null;
    }
    return;
  }

  const player = getPlayer(state, unit.playerId)!;
  const cell = state.grid[unit.pos.r][unit.pos.c];
  const isRat = unit.kind === 'rat';

  // Reset door progress if unit left the door cell
  if (unit.doorKeyPos && !isSamePos(unit.doorKeyPos, unit.pos)) {
    unit.doorTurnsLeft = 0;
    unit.doorKeyPos = null;
  }

  if (cell.type === 'empty' || cell.type === 'empty_skulls' || cell.type === 'bridge' || cell.type === 'tent') {
    return;
  }

  if (cell.type === 'bridge_broken') {
    if (!isRat) {
      sendUnitToBase(state, unit, true, 'сломанный мост', cameFrom);
    }
    return;
  }

  // Ghost and Fire Elemental: if stepped onto while closed, hero deals immediate damage first!
  if ((cell.type === 'ghost' || cell.type === 'fire_elemental') && (cell.monsterHp ?? 0) > 0 && !isRat) {
    if (justFlipped && unit.cloakTurns === 0) {
      const dmg = getUnitDamage(unit);
      cell.monsterHp = (cell.monsterHp ?? 1) - dmg;
      setFx(state, 'hit', unit.pos, `-${dmg}`);
      addLog(
        state,
        `${unit.name} сразу бьёт «${CELL_CATALOG[cell.type].name}» на ${dmg} урон (осталось ХП: ${Math.max(0, cell.monsterHp)}).`,
        player.color
      );
      if (cell.monsterHp <= 0) {
        addLog(state, `«${CELL_CATALOG[cell.type].name}» побеждён! Клетка стала пустой.`, player.color);
        replaceCellWithEmpty(state, unit.pos);
        state.turn.attackUsed = true;
        state.turn.movesRemaining = 0;
        return;
      }
      state.turn.attackUsed = true;
    }

    if (unit.cloakTurns === 0 && !isUnitInTent(state, unit)) {
      const hitKey = `${unit.pos.r},${unit.pos.c}:${unit.id}`;
      state.turn.minibossHitKeys = [...(state.turn.minibossHitKeys ?? []), hitKey];
      addLog(state, `«${CELL_CATALOG[cell.type].name}» немедленно атакует ${unit.name}!`, player.color);
      damageUnit(state, unit, 1, CELL_CATALOG[cell.type].name);
    } else {
      addLog(state, `${unit.name} избегает немедленной атаки «${CELL_CATALOG[cell.type].name}» (невидимость или палатка).`, player.color);
    }
    state.turn.movesRemaining = 0;
    return;
  }

  if (cell.type === 'walls' && !isRat) {
    unit.wallsWarning = true;
    addLog(state, `${unit.name} в «Сужающихся стенах»! В следующий ход обязательно покиньте клетку.`, player.color);
    return;
  }

  if (cell.type === 'runes' && !isRat) {
    if (unit.runesTurns === 0) unit.runesTurns = 1;
    addLog(state, `${unit.name} встал(а) на «Возвращающие руны». Если остаться больше 1 хода — телепорт на базу с вещами.`, player.color);
    return;
  }

  if (cell.type === 'wine' && !isRat) {
    unit.wineSkip = 1;
    state.turn.movesRemaining = 0;
    addLog(state, `${unit.name} попал(а) в «Винный погреб» и пропускает следующий ход.`, player.color);
    return;
  }

  if (cell.type === 'crystal' && !isRat) {
    // Do not recursively re-trigger Crystal Room during an active Crystal Round
    if (getCurrentPlayer(state).crystalActive || state.turn.crystalResume) {
      addLog(state, `«Кристальная комната» уже активна — повторного запуска нет.`);
      return;
    }
    if (cell.crystalUsed) {
      addLog(state, `Эта «Кристальная комната» уже сработала один раз: теперь она работает как пустая.`, player.color);
      return;
    }
    const activePlayers = state.players.filter((p) => !p.surrendered);
    if (activePlayers.length >= 2) {
      cell.crystalUsed = true;
      const acting = getCurrentPlayer(state);
      const startPosInActive = Math.max(0, activePlayers.findIndex((p) => p.id === acting.id));
      const queue: { actorPlayerId: string; targetOwnerId: string }[] = [];
      for (let i = 0; i < activePlayers.length; i++) {
        const actor = activePlayers[(startPosInActive + i) % activePlayers.length];
        const target = activePlayers[(startPosInActive + i + 1) % activePlayers.length];
        queue.push({ actorPlayerId: actor.id, targetOwnerId: target.id });
      }
      // Save rogue / triggering unit's remaining steps so they continue right after everyone takes their swap turn!
      state.turn.crystalResume = {
        triggerPlayerIndex: state.turn.playerIndex,
        triggerUnitId: unit.id,
        movesRemaining: state.turn.movesRemaining,
      };
      const first = queue.shift()!;
      state.turn.crystalQueue = queue;

      const firstActorIdx = state.players.findIndex((p) => p.id === first.actorPlayerId);
      const firstActor = state.players[firstActorIdx];
      const firstTarget = getPlayer(state, first.targetOwnerId)!;
      state.turn.playerIndex = firstActorIdx;
      firstActor.crystalActive = true;
      firstActor.controlledOwnerId = firstTarget.id;
      firstActor.activatedArtifactThisTurn = false;
      state.turn.selectedUnitId = null;
      state.turn.lockedUnitId = null;
      state.turn.movesRemaining = 1;
      state.turn.hasActed = false;
      state.turn.attackUsed = false;

      const resumeNote =
        state.turn.crystalResume.movesRemaining > 0
          ? ` ${unit.name} продолжит движение после окончания раунда.`
          : '';
      const orderText = [
        `${firstActor.name} за ${firstTarget.name}`,
        ...state.turn.crystalQueue.map((q) => {
          const a = getPlayer(state, q.actorPlayerId)?.name ?? '?';
          const t = getPlayer(state, q.targetOwnerId)?.name ?? '?';
          return `${a} за ${t}`;
        }),
      ].join(' → ');
      addLog(
        state,
        `«Кристальная комната»! Немедленный обмен ходами (${orderText}), без активации артефактов.${resumeNote}`,
        firstActor.color
      );
    }
    return;
  }

  if (cell.type === 'time_good' && !isRat) {
    if (state.turn.isBonusTurn) {
      addLog(state, `«Сломанное время (+)»: дополнительный ход уже используется — повторный бонус не начисляется.`, player.color);
      return;
    }
    state.turn.pendingExtraTurnUnitId = unit.id;
    addLog(state, `«Сломанное время (+)»: ${unit.name} получает ещё 1 дополнительный ход!`, player.color);
    return;
  }

  if (cell.type === 'time_bad' && !isRat) {
    getCurrentPlayer(state).skipNextTurn = true;
    addLog(state, `«Сломанное время (−)»: ${getCurrentPlayer(state).name} пропустит свой следующий ход!`, player.color);
    return;
  }

  if ((cell.type === 'trial_a' || cell.type === 'trial_b' || cell.type === 'trial_lava') && !isRat) {
    if (unit.trialProgress === 0) {
      unit.trialProgress = 1;
      const maxSteps = CELL_CATALOG[cell.type].trialSteps ?? 2;
      addLog(state, `${unit.name} встал(а) на «${CELL_CATALOG[cell.type].name}» (шаг I из ${maxSteps}).`, player.color);
    }
    return;
  }

  if (cell.type === 'ice' && !isRat && cameFrom) {
    const moveDir = getDirectionBetween(cameFrom, unit.pos);
    if (!moveDir) return;
    const nextPos = getStepPos(unit.pos, moveDir);
    const canSlideForward =
      isInsideBoard(nextPos) &&
      !isEdgeBlockedByTrolls(state, unit.pos, nextPos, unit) &&
      !isEdgeBlockedByDoor(state, unit.pos, nextPos, unit);

    const targetPos = canSlideForward ? nextPos : cameFrom;
    setFx(state, 'slide', targetPos);
    addLog(
      state,
      canSlideForward
        ? `${unit.name} скользит по льду дальше.`
        : `${unit.name} отскакивает от преграды на льду назад.`,
      player.color
    );

    const prev = { ...unit.pos };
    unit.pos = { ...targetPos };
    if (unit.ridingHorse) state.horse.pos = { ...targetPos };
    state.turn.lastStepFrom = prev;

    if (isInsideBoard(targetPos)) {
      const targetWasClosed = !state.grid[targetPos.r][targetPos.c].revealed;
      flipCellIfClosed(state, targetPos, unit.name, player.color);
      strikeEnemiesOnArrival(state, unit);
      // Avoid infinite ping-pong between two adjacent ice tiles
      if (state.grid[targetPos.r][targetPos.c].type === 'ice' && depth >= 4) {
        addLog(state, `Скольжение по льду остановилось.`);
        return;
      }
      resolveCellEffect(state, unit, prev, depth + 1, targetWasClosed);
    }
    return;
  }

  if ((cell.type === 'boulder' || cell.type === 'sign_1' || cell.type === 'sign_2' || cell.type === 'sign_3') && !isRat) {
    const dirs = getArrowDirections(cell);
    const validTargets = dirs
      .map((d) => getStepPos(unit.pos, d))
      .filter((p) => isCellPassableBase(state, p, unit) && !isEdgeBlockedByTrolls(state, unit.pos, p, unit));

    if (validTargets.length === 0) {
      addLog(state, `Стрелки «${CELL_CATALOG[cell.type].name}» упираются в преграду.`, player.color);
      return;
    }

    if (validTargets.length === 1) {
      const dest = validTargets[0];
      const prev = { ...unit.pos };
      unit.pos = { ...dest };
      if (unit.ridingHorse) state.horse.pos = { ...dest };
      addLog(state, `${unit.name} автоматически перемещается по стрелке.`, player.color);
      if (isInsideBoard(dest)) {
        const destWasClosed = !state.grid[dest.r][dest.c].revealed;
        flipCellIfClosed(state, dest, unit.name, player.color);
        strikeEnemiesOnArrival(state, unit);
        resolveCellEffect(state, unit, prev, depth + 1, destWasClosed);
      }
      return;
    }

    state.pendingChoice = {
      kind: cell.type === 'boulder' ? 'boulder' : 'sign',
      unitId: unit.id,
      cellPos: { ...unit.pos },
      options: validTargets,
      title: CELL_CATALOG[cell.type].name,
      description: 'Выберите подсвеченное направление для немедленного перемещения.',
    };
    return;
  }

  if (cell.type === 'portal' && !isRat) {
    const others = getOtherOpenFreePortals(state, unit.pos, unit);
    if (others.length === 0) {
      addLog(state, `Открыт лишь один свободный портал — работает как пустая комната.`, player.color);
      return;
    }
    state.pendingChoice = {
      kind: 'portal',
      unitId: unit.id,
      fromPos: { ...unit.pos },
      options: others,
      title: 'Портал (по желанию)',
      description: 'Нажмите на подсвеченный открытый портал для телепортации или «Остаться», чтобы не переноситься.',
    };
    return;
  }

  if (cell.type === 'control' && !isRat) {
    const validPositions: Pos[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cc = state.grid[r][c];
        if (!cc.revealed || cc.type === 'dragon_lair') continue;
        if (cc.artifacts.length > 0) continue;
        if (state.units.some((u) => u.alive && isSamePos(u.pos, { r, c }))) continue;
        if (state.dragon.spawned && state.dragon.alive && isSamePos(state.dragon.pos, { r, c })) continue;
        if (state.horse.discovered && isSamePos(state.horse.pos, { r, c })) continue;
        if (state.horse.cartDiscovered && !state.horse.hasCart && state.horse.cartPos && isSamePos(state.horse.cartPos, { r, c })) continue;
        validPositions.push({ r, c });
      }
    }
    if (validPositions.length >= 2) {
      state.pendingChoice = {
        kind: 'control_swap',
        unitId: unit.id,
        firstPos: null,
        validPositions,
        title: 'Центр управления',
        description: 'Обязательно выберите 2 открытые пустые клетки, чтобы поменять их местами.',
      };
    } else {
      addLog(
        state,
        `«Центр управления»: недостаточно открытых пустых клеток для обмена (нужно минимум 2) — эффект пропущен.`,
        player.color
      );
    }
    return;
  }
}

export function performMove(state: GameState, unitId: string, to: Pos): GameState {
  const s = cloneState(state);
  if (s.phase !== 'PLAYING' || s.pendingChoice) return s;

  const unit = getUnit(s, unitId);
  if (!unit) return s;

  // Save snapshot for undo on the FIRST action of the turn
  const acting = getCurrentPlayer(s);
  if (!s.turn.hasActed) {
    pushUndoSnapshot(s, `Ход ${acting.name} (${unit.name})`, acting.id);
    if (!s.turn.isBonusTurn && !s.turn.isRatTurn) {
      s.opponentLastTurnSnapshot = {
        playerId: acting.id,
        serializedState: serializeSnapshotState(state),
      };
    }
  }

  // Record previous position for potential Time-Turner
  if (!s.turn.prevPosBeforeMove[unit.id]) {
    s.turn.prevPosBeforeMove[unit.id] = { ...unit.pos };
  }

  // Trial step advance on same cell
  if (isSamePos(unit.pos, to) && isInsideBoard(to)) {
    const cell = s.grid[to.r][to.c];
    const maxSteps = CELL_CATALOG[cell.type].trialSteps ?? 0;
    if (maxSteps > 0 && unit.trialProgress < maxSteps) {
      unit.trialProgress += 1;
      s.turn.lockedUnitId = unit.id;
      s.turn.selectedUnitId = unit.id;
      s.turn.hasActed = true;
      s.turn.movesRemaining = Math.max(0, s.turn.movesRemaining - 1);
      addLog(s, `${unit.name} продвигается по полосе испытаний: шаг ${unit.trialProgress} из ${maxSteps}.`, getPlayer(s, unit.playerId)?.color);
      setFx(s, 'flip', to);
      return s;
    }
  }

  const legal = getLegalStepTargets(s, unit);
  if (!legal.some((p) => isSamePos(p, to))) return s;

  const player = getPlayer(s, unit.playerId)!;
  const from = { ...unit.pos };
  s.turn.lockedUnitId = unit.id;
  s.turn.selectedUnitId = unit.id;
  s.turn.hasActed = true;
  s.turn.movesRemaining = Math.max(0, s.turn.movesRemaining - 1);
  s.turn.lastStepFrom = from;

  // Leaving walls cell clears warning
  if (unit.wallsWarning && !isSamePos(from, to)) {
    unit.wallsWarning = false;
  }
  // Leaving runes cell resets runes counter
  if (unit.runesTurns > 0 && !isSamePos(from, to)) {
    unit.runesTurns = 0;
  }
  // Leaving trial cell resets trial progress
  if (unit.trialProgress > 0 && !isSamePos(from, to)) {
    unit.trialProgress = 0;
  }

  // Check if moving into a live miniboss cell -> melee attack without entering!
  if (isInsideBoard(to)) {
    const targetCell = s.grid[to.r][to.c];
    if (
      targetCell.revealed &&
      (targetCell.type === 'ghost' || targetCell.type === 'fire_elemental') &&
      (targetCell.monsterHp ?? 0) > 0 &&
      unit.kind !== 'rat'
    ) {
      if (unit.kind === 'wizard') return state;
      const dmg = getUnitDamage(unit);
      if (unit.cloakTurns > 0) unit.cloakTurns = 0;
      targetCell.monsterHp = (targetCell.monsterHp ?? 1) - dmg;
      setFx(s, 'hit', to, `-${dmg}`);
      addLog(s, `${unit.name} бьёт «${CELL_CATALOG[targetCell.type].name}» на ${dmg} урон (осталось ХП: ${Math.max(0, targetCell.monsterHp)}).`, player.color);
      if (targetCell.monsterHp <= 0) {
        addLog(s, `«${CELL_CATALOG[targetCell.type].name}» побеждён! Клетка стала пустой.`, player.color);
        replaceCellWithEmpty(s, to);
      } else if (unit.cloakTurns === 0 && !isUnitInTent(s, unit)) {
        // Surviving miniboss immediately counter-attacks the melee attacker!
        const hitKey = `${to.r},${to.c}:${unit.id}`;
        s.turn.minibossHitKeys = [...(s.turn.minibossHitKeys ?? []), hitKey];
        addLog(s, `«${CELL_CATALOG[targetCell.type].name}» сразу отвечает ударом по ${unit.name}!`, player.color);
        damageUnit(s, unit, 1, CELL_CATALOG[targetCell.type].name);
      }
      s.turn.attackUsed = true;
      s.turn.movesRemaining = 0;
      return s;
    }

    // Check melee attack on Dragon!
    if (s.dragon.spawned && s.dragon.alive && isSamePos(s.dragon.pos, to)) {
      if (unit.kind === 'rat' || unit.kind === 'wizard') return state;
      const dmg = getUnitDamage(unit);
      if (unit.cloakTurns > 0) unit.cloakTurns = 0;
      s.dragon.hp -= dmg;
      s.dragon.engagedPlayerId = unit.playerId;
      setFx(s, 'hit', to, `-${dmg}`);
      addLog(s, `${unit.name} атакует Дракона на ${dmg} урон (осталось ХП: ${Math.max(0, s.dragon.hp)}/4)!`, player.color);
      if (s.dragon.hp <= 0) {
        killDragon(s, player);
      }
      s.turn.attackUsed = true;
      s.turn.movesRemaining = 0;
      return s;
    }
  }

  // Normal move!
  unit.pos = { ...to };
  if (unit.ridingHorse) {
    s.horse.pos = { ...to };
    if (s.horse.hasCart) s.horse.cartPos = { ...to };
    // Sync second rider if riding in cart
    for (const rid of s.horse.riderIds) {
      const rUnit = getUnit(s, rid);
      if (rUnit) rUnit.pos = { ...to };
    }
  }

  // Check melee attack on enemy unit standing on `to`
  const enemiesHere = s.units.filter(
    (u) => u.alive && u.playerId !== unit.playerId && isSamePos(u.pos, to)
  );
  if (enemiesHere.length > 0 && unit.cloakTurns === 0) {
    const dmg = getUnitDamage(unit);
    damageAllAt(s, to, unit.playerId, dmg, unit.name);
    s.turn.attackUsed = true;
  }

  if (isInsideBoard(to)) {
    const wasClosed = !s.grid[to.r][to.c].revealed;
    const cell = flipCellIfClosed(s, to, unit.name, player.color);
    const hadCrystalResumeBefore = Boolean(s.turn.crystalResume);
    // Stop remaining movement if trapped on wine/walls/trial/boulder/portal/monster
    resolveCellEffect(s, unit, from, 0, wasClosed);
    // If Crystal Room just triggered, immediately hand control to the Crystal Round!
    if (!hadCrystalResumeBefore && s.turn.crystalResume) {
      checkAutoVictory(s);
      return s;
    }
    // Only traps that forcibly stop movement right away end the hero's remaining steps (moving out or onto walls/trials/lair costs strictly 1 speed)
    if (
      (wasClosed && (cell.type === 'wine' || cell.type === 'ghost' || cell.type === 'fire_elemental')) ||
      (unit.kind !== 'rat' && (cell.type === 'time_good' || cell.type === 'time_bad'))
    ) {
      s.turn.movesRemaining = 0;
    }
  } else {
    resolveCellEffect(s, unit, from, 0);
  }

  checkAutoVictory(s);
  return s;
}

function killDragon(state: GameState, killer: PlayerState) {
  state.dragon.alive = false;
  state.dragon.hp = 0;
  const lair = state.dragon.pos;
  state.grid[lair.r][lair.c].artifacts.push({
    id: nextId(state, 'art'),
    type: 'dragon_heart',
    activatedByUnitId: null,
    activatedByPlayerId: null,
    activatedReady: false,
    activationTurnsLeft: 0,
    consumed: false,
    deliveredToPlayerId: null,
  });
  setFx(state, 'death', lair);
  addLog(state, `Дракон повержен командой «${killer.name}»! На его месте осталось «Драконье сердце» (5 ПО).`, killer.color);
}

export function performWizardAttack(state: GameState, wizardId: string, targetId: string, kind: 'unit' | 'monster' | 'dragon'): GameState {
  const s = cloneState(state);
  if (s.phase !== 'PLAYING' || s.pendingChoice) return s;
  const wizard = getUnit(s, wizardId);
  if (!wizard || wizard.kind !== 'wizard') return s;

  const acting = getCurrentPlayer(s);
  if (!s.turn.hasActed) {
    pushUndoSnapshot(s, `Магия ${wizard.name}`, acting.id);
    s.opponentLastTurnSnapshot = {
      playerId: acting.id,
      serializedState: serializeSnapshotState(state),
    };
  }

  const valid = getWizardRangedTargets(s, wizard);
  const found = valid.find((t) => t.kind === kind && t.id === targetId);
  if (!found) return s;

  const player = getPlayer(s, wizard.playerId)!;
  const dmg = wizard.bookDamageTurns > 0 ? 2 : 1;
  if (wizard.cloakTurns > 0) wizard.cloakTurns = 0;

  if (kind === 'unit') {
    const enemy = getUnit(s, targetId);
    if (enemy) damageAllAt(s, enemy.pos, wizard.playerId, dmg, `${wizard.name} (магия)`, { from: wizard.pos, style: 'magic' });
  } else if (kind === 'monster') {
    const cell = s.grid[found.pos.r][found.pos.c];
    cell.monsterHp = (cell.monsterHp ?? 1) - dmg;
    setFx(s, 'magic', found.pos, `-${dmg}`, { from: wizard.pos, style: 'magic' });
    addLog(s, `${wizard.name} бьёт магией «${CELL_CATALOG[cell.type].name}» на ${dmg} урон (осталось ХП: ${Math.max(0, cell.monsterHp)}).`, player.color);
    if (cell.monsterHp <= 0) {
      addLog(s, `«${CELL_CATALOG[cell.type].name}» уничтожен!`, player.color);
      replaceCellWithEmpty(s, found.pos);
    }
  } else if (kind === 'dragon') {
    s.dragon.hp -= dmg;
    s.dragon.engagedPlayerId = wizard.playerId;
    setFx(s, 'magic', s.dragon.pos, `-${dmg}`, { from: wizard.pos, style: 'magic' });
    addLog(s, `${wizard.name} бьёт магией Дракона на ${dmg} урон (осталось ХП: ${Math.max(0, s.dragon.hp)}/4)!`, player.color);
    if (s.dragon.hp <= 0) killDragon(s, player);
  }

  s.turn.lockedUnitId = wizard.id;
  s.turn.hasActed = true;
  s.turn.attackUsed = true;
  s.turn.movesRemaining = 0;
  checkAutoVictory(s);
  return s;
}

export function performMeleeAttackInPlace(
  state: GameState,
  unitId: string,
  targetId: string,
  kind: 'unit' | 'monster' | 'dragon'
): GameState {
  const s = cloneState(state);
  if (s.phase !== 'PLAYING' || s.pendingChoice) return s;
  const unit = getUnit(s, unitId);
  if (!unit || (unit.kind !== 'warrior' && unit.kind !== 'rogue')) return s;

  const valid = getSameCellMeleeTargets(s, unit);
  const found = valid.find((t) => t.kind === kind && t.id === targetId);
  if (!found) return s;

  const acting = getCurrentPlayer(s);
  if (!s.turn.hasActed) {
    pushUndoSnapshot(s, `Атака ${unit.name}`, acting.id);
    s.opponentLastTurnSnapshot = {
      playerId: acting.id,
      serializedState: serializeSnapshotState(state),
    };
  }

  const player = getPlayer(s, unit.playerId)!;
  const dmg = getUnitDamage(unit);
  if (unit.cloakTurns > 0) unit.cloakTurns = 0;

  if (kind === 'unit') {
    const enemy = getUnit(s, targetId);
    if (enemy) damageAllAt(s, enemy.pos, unit.playerId, dmg, unit.name);
  } else if (kind === 'monster') {
    const cell = s.grid[found.pos.r][found.pos.c];
    cell.monsterHp = (cell.monsterHp ?? 1) - dmg;
    setFx(s, 'hit', found.pos, `-${dmg}`);
    addLog(
      s,
      `${unit.name} бьёт «${CELL_CATALOG[cell.type].name}» на своей клетке на ${dmg} урон (осталось ХП: ${Math.max(0, cell.monsterHp)}).`,
      player.color
    );
    if (cell.monsterHp <= 0) {
      addLog(s, `«${CELL_CATALOG[cell.type].name}» побеждён! Клетка стала пустой.`, player.color);
      replaceCellWithEmpty(s, found.pos);
    } else if (!isUnitInTent(s, unit)) {
      const hitKey = `${found.pos.r},${found.pos.c}:${unit.id}`;
      s.turn.minibossHitKeys = [...(s.turn.minibossHitKeys ?? []), hitKey];
      addLog(s, `«${CELL_CATALOG[cell.type].name}» сразу отвечает ударом по ${unit.name}!`, player.color);
      damageUnit(s, unit, 1, CELL_CATALOG[cell.type].name);
    }
  } else if (kind === 'dragon') {
    s.dragon.hp -= dmg;
    s.dragon.engagedPlayerId = unit.playerId;
    setFx(s, 'hit', s.dragon.pos, `-${dmg}`);
    addLog(
      s,
      `${unit.name} атакует Дракона на своей клетке на ${dmg} урон (осталось ХП: ${Math.max(0, s.dragon.hp)}/4)!`,
      player.color
    );
    if (s.dragon.hp <= 0) killDragon(s, player);
  }

  s.turn.lockedUnitId = unit.id;
  s.turn.hasActed = true;
  s.turn.attackUsed = true;
  // Атака на месте тратит 1 клетку скорости (плут с 2 клетками может после неё ещё сделать шаг)
  s.turn.movesRemaining = Math.max(0, s.turn.movesRemaining - 1);
  checkAutoVictory(s);
  return s;
}

export function performPickupArtifact(state: GameState, unitId: string, artifactId?: string): GameState {
  const s = cloneState(state);
  const unit = getUnit(s, unitId);
  if (!unit || !isInsideBoard(unit.pos)) return s;
  const cell = s.grid[unit.pos.r][unit.pos.c];
  if (cell.artifacts.length === 0) return s;

  if (cell.artifacts.length > 1 && !artifactId) {
    s.pendingChoice = {
      kind: 'pickup_item',
      unitId: unit.id,
      cellPos: { ...unit.pos },
      items: cell.artifacts.map((i) => ({ ...i })),
      title: 'Выберите артефакт',
      description: 'На клетке лежит несколько предметов.',
    };
    return s;
  }

  const targetIdx = artifactId ? cell.artifacts.findIndex((i) => i.id === artifactId) : 0;
  if (targetIdx < 0) return s;
  const art = cell.artifacts[targetIdx];

  // Check carry capacity (taking Bag always allowed since it expands limit!)
  if (art.type !== 'art_bag' && unit.items.length >= getCarryLimit(unit)) {
    addLog(s, `${unit.name} не может нести больше 1 артефакта без «Сумки хранения».`);
    return s;
  }

  // If enemy picks up dropped activated (unused) artifact, it resets to normal!
  if (art.activatedByPlayerId && art.activatedByPlayerId !== unit.playerId) {
    art.activatedByPlayerId = null;
    art.activatedByUnitId = null;
    art.activatedReady = false;
    art.activationTurnsLeft = 0;
    addLog(s, `${unit.name} подобрал(а) активированный чужой артефакт — теперь он снова обычный и принесёт ПО!`, getPlayer(s, unit.playerId)?.color);
  }

  cell.artifacts.splice(targetIdx, 1);
  unit.items.push(art);
  s.pendingChoice = null;
  setFx(s, 'pickup', unit.pos);
  addLog(s, `${unit.name} взял(а) «${ARTIFACT_CATALOG[art.type].name}».`, getPlayer(s, unit.playerId)?.color);

  // If currently on own base (edge case), deliver immediately
  if (isOnOwnBase(s, unit)) {
    deliverItemsAtBase(s, unit, getPlayer(s, unit.playerId)!);
  }
  checkAutoVictory(s);
  return s;
}

export function performDropArtifact(state: GameState, unitId: string, artifactId: string): GameState {
  const s = cloneState(state);
  const unit = getUnit(s, unitId);
  if (!unit || !isInsideBoard(unit.pos)) return s;
  const idx = unit.items.findIndex((i) => i.id === artifactId);
  if (idx < 0) return s;
  const [item] = unit.items.splice(idx, 1);
  s.grid[unit.pos.r][unit.pos.c].artifacts.push(item);
  addLog(s, `${unit.name} положил(а) «${ARTIFACT_CATALOG[item.type].name}» на клетку.`, getPlayer(s, unit.playerId)?.color);
  return s;
}

export function performActivateArtifact(state: GameState, unitId: string, artifactId: string): GameState {
  const s = cloneState(state);
  const acting = getCurrentPlayer(s);
  if (acting.crystalActive) {
    addLog(s, `В «Кристальной комнате» активировать артефакты нельзя!`, acting.color);
    return s;
  }
  if (s.turn.crownReturn) {
    addLog(s, `Под действием «Короны разума» нельзя активировать артефакты контролируемого героя.`, acting.color);
    return s;
  }
  if (acting.activatedArtifactThisTurn) {
    addLog(s, `За ход можно активировать только 1 артефакт.`, acting.color);
    return s;
  }
  const unit = getUnit(s, unitId);
  if (!unit) return s;
  const art = unit.items.find((i) => i.id === artifactId && !i.consumed);
  if (!art || !ARTIFACT_CATALOG[art.type].canActivate || art.activatedByPlayerId) return s;

  art.activatedByUnitId = unit.id;
  art.activatedByPlayerId = unit.playerId;
  art.activatedReady = false; // usable from NEXT turn
  art.activationTurnsLeft = 3;
  acting.activatedArtifactThisTurn = true;

  setFx(s, 'magic', unit.pos);
  addLog(s, `${unit.name} активирует «${ARTIFACT_CATALOG[art.type].name}». Использовать можно со следующего хода (действует 3 хода).`, acting.color);
  return s;
}

export function performUseArtifact(state: GameState, unitId: string, artifactId: string): GameState {
  const s = cloneState(state);
  if (s.turn.crownReturn) return s;
  if (getCurrentPlayer(s).crystalActive) {
    addLog(s, `Во время «Кристальной комнаты» использовать артефакты нельзя!`, getCurrentPlayer(s).color);
    return s;
  }
  const unit = getUnit(s, unitId);
  if (!unit) return s;
  const player = getPlayer(s, unit.playerId)!;
  const art = unit.items.find((i) => i.id === artifactId && !i.consumed);
  if (!art || !art.activatedReady || art.activatedByUnitId !== unit.id) return s;

  const consume = () => {
    art.consumed = true;
    unit.items = unit.items.filter((i) => i.id !== art.id);
  };

  switch (art.type) {
    case 'art_armor': {
      unit.armorEquipped = true;
      unit.maxHp += 1;
      unit.hp += 1;
      consume();
      setFx(s, 'pickup', unit.pos);
      addLog(s, `${unit.name} надевает «Броню древнего воина» (+1 ХП до гибели героя)!`, player.color);
      return s;
    }
    case 'art_cloak': {
      unit.cloakTurns = 5;
      consume();
      setFx(s, 'magic', unit.pos);
      addLog(s, `${unit.name} надевает «Плащ-невидимку» на 5 ходов!`, player.color);
      return s;
    }
    case 'art_potion': {
      if (unit.trialProgress > 0 && isInsideBoard(unit.pos)) {
        const cell = s.grid[unit.pos.r][unit.pos.c];
        const maxSteps = CELL_CATALOG[cell.type].trialSteps ?? 2;
        unit.trialProgress = maxSteps;
        consume();
        setFx(s, 'magic', unit.pos);
        addLog(s, `${unit.name} выпивает «Зелье силы» и проходит полосу испытаний мгновенно!`, player.color);
      } else {
        addLog(s, `«Зелье силы» применяется на полосе испытаний.`);
      }
      return s;
    }
    case 'art_ratstaff': {
      const rat: UnitState = {
        id: nextId(s, 'rat'),
        kind: 'rat',
        playerId: unit.playerId,
        name: `${TEAM_META[player.color].name} крыса`,
        pos: { ...unit.pos },
        hp: 1,
        maxHp: 1,
        alive: true,
        soulSold: false,
        armorEquipped: false,
        items: [],
        trialProgress: 0,
        wallsWarning: false,
        runesTurns: 0,
        wineSkip: 0,
        doorTurnsLeft: 0,
        doorKeyPos: null,
        petrifiedTurns: 0,
        poisonedByPlayerId: null,
        cloakTurns: 0,
        savePos: null,
        saveTurnsLeft: 0,
        bookDamageTurns: 0,
        bookSpeedTurns: 0,
        ratTurnsLeft: 3,
        ridingHorse: false,
      };
      s.units.push(rat);
      s.turn.pendingRatTurn = true;
      consume();
      setFx(s, 'magic', unit.pos);
      addLog(s, `${unit.name} призывает крысу на 3 хода (доп. ход после основного)!`, player.color);
      return s;
    }
    case 'art_book': {
      const roll = rollD6();
      s.turn.lastDiceRoll = roll;
      consume();
      setFx(s, 'dice', unit.pos, String(roll));
      if (roll <= 2) {
        const opts: Pos[] = [];
        for (const d of ['N', 'E', 'S', 'W'] as Direction[]) {
          const p = getStepPos(unit.pos, d);
          if (isInsideBoard(p)) opts.push(p);
        }
        s.pendingChoice = {
          kind: 'book_teleport',
          unitId: unit.id,
          artifactId: art.id,
          options: opts,
          title: `Книга заклинаний: выпало ${roll}`,
          description: 'Выберите соседнюю комнату для телепортации.',
        };
      } else if (roll <= 4) {
        unit.bookDamageTurns = 2;
        addLog(s, `«Книга заклинаний» (${roll}): урон ${unit.name} равен 2 на следующие 2 хода!`, player.color);
      } else {
        unit.bookSpeedTurns = 3;
        addLog(s, `«Книга заклинаний» (${roll}): скорость ${unit.name} +1 на следующие 3 хода!`, player.color);
      }
      return s;
    }
    case 'art_hourglass': {
      if (!s.opponentLastTurnSnapshot) {
        addLog(s, `Нет хода соперника для отката.`);
        return s;
      }
      const restored = JSON.parse(s.opponentLastTurnSnapshot.serializedState) as GameState;
      restored.undoStack = s.undoStack;
      // Mark hourglass consumed on restored unit if present
      const rUnit = restored.units.find((u) => u.id === unit.id);
      if (rUnit) {
        rUnit.items = rUnit.items.filter((i) => i.id !== art.id);
      }
      restored.turn.playerIndex = restored.players.findIndex((p) => p.id === player.id);
      restored.turn.selectedUnitId = null;
      restored.turn.lockedUnitId = null;
      restored.turn.hasActed = false;
      restored.turn.isBonusTurn = true;
      restored.turn.movesRemaining = 1;
      restored.pendingChoice = null;
      restored.opponentLastTurnSnapshot = null;
      addLog(restored, `${unit.name} использует «Маховик времени»! Последний ход соперника отменён, ${player.name} получает доп. ход.`, player.color);
      return restored;
    }
    case 'art_map': {
      let closedCount = 0;
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (!s.grid[r][c].revealed) closedCount++;
        }
      }
      if (closedCount === 0) {
        addLog(s, `Все клетки уже открыты!`);
        return s;
      }
      consume();
      s.pendingChoice = {
        kind: 'map_reveal',
        unitId: unit.id,
        artifactId: art.id,
        remaining: Math.min(3, closedCount),
        revealedIds: [],
        title: 'Карта подземелья',
        description: `Нажмите на ${Math.min(3, closedCount)} закрытые клетки, чтобы открыть их.`,
      };
      return s;
    }
    case 'art_save': {
      const opts: Pos[] = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (s.grid[r][c].revealed) opts.push({ r, c });
        }
      }
      if (opts.length === 0) return s;
      consume();
      s.pendingChoice = {
        kind: 'save_place',
        unitId: unit.id,
        artifactId: art.id,
        options: opts,
        title: 'Место сохранения',
        description: 'Выберите открытую комнату для метки. Через 4 хода герой вернётся сюда.',
      };
      return s;
    }
    case 'art_tapok': {
      const opts: Pos[] = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (s.grid[r][c].revealed && s.grid[r][c].type === 'trolls' && Math.abs(r - unit.pos.r) + Math.abs(c - unit.pos.c) <= 1) opts.push({ r, c });
        }
      }
      if (opts.length === 0) {
        addLog(s, `Рядом (в упор) нет троллей-громил. Тапок только усиливает ближний бой: урон = 2.`);
        return s;
      }
      s.pendingChoice = {
        kind: 'tapok_trolls',
        unitId: unit.id,
        artifactId: art.id,
        options: opts,
        title: 'Тапок бесконечности',
        description: 'Тапок действует только в упор: выберите троллей на своей или соседней клетке (или закройте — урон 2 останется).',
      };
      return s;
    }
    case 'art_medusa': {
      const targets = s.units.filter(
        (u) =>
          u.alive &&
          u.playerId !== unit.playerId &&
          u.cloakTurns === 0 &&
          !isOnAnyBase(s, u.pos) &&
          Math.abs(u.pos.r - unit.pos.r) + Math.abs(u.pos.c - unit.pos.c) === 1
      );
      if (targets.length === 0) {
        addLog(s, `Рядом (на соседней клетке) нет вражеского героя для «Портрета Медузы».`);
        return s;
      }
      s.pendingChoice = {
        kind: 'medusa_target',
        unitId: unit.id,
        artifactId: art.id,
        targetUnitIds: targets.map((t) => t.id),
        title: 'Портрет Медузы',
        description: 'Выберите соседнего вражеского героя — он окаменеет на 3 хода.',
      };
      return s;
    }
    case 'art_poison': {
      const targets = s.units.filter(
        (u) =>
          u.alive &&
          u.playerId !== unit.playerId &&
          u.cloakTurns === 0 &&
          !isOnAnyBase(s, u.pos) &&
          Math.abs(u.pos.r - unit.pos.r) + Math.abs(u.pos.c - unit.pos.c) <= 2
      );
      if (targets.length === 0) {
        addLog(s, `В радиусе 2 клеток нет врага для «Отравляющего посоха».`);
        return s;
      }
      s.pendingChoice = {
        kind: 'poison_target',
        unitId: unit.id,
        artifactId: art.id,
        targetUnitIds: targets.map((t) => t.id),
        title: 'Отравляющий посох',
        description: 'Выберите врага на расстоянии ≤ 2 для отравления.',
      };
      return s;
    }
    case 'art_chest': {
      const targets = s.units.filter(
        (u) =>
          u.alive &&
          u.kind === 'goblin' &&
          u.playerId !== unit.playerId &&
          Math.abs(u.pos.r - unit.pos.r) + Math.abs(u.pos.c - unit.pos.c) <= 2
      );
      if (targets.length === 0) {
        addLog(s, `В радиусе 2 клеток нет вражеского гоблина для переманивания.`);
        return s;
      }
      s.pendingChoice = {
        kind: 'chest_target',
        unitId: unit.id,
        artifactId: art.id,
        targetUnitIds: targets.map((t) => t.id),
        title: 'Сундук с золотой монетой',
        description: 'Нажмите на вражеского гоблина, чтобы переманить его.',
      };
      return s;
    }
    case 'art_crown': {
      s.pendingChoice = {
        kind: 'crown_mode',
        unitId: unit.id,
        artifactId: art.id,
        title: 'Корона разума',
        description: 'Выберите эффект короны.',
      };
      return s;
    }
    default:
      return s;
  }
}

export function triggerPoisonDamage(state: GameState, targetUnitId: string): GameState {
  const s = cloneState(state);
  const target = getUnit(s, targetUnitId);
  if (!target || !target.poisonedByPlayerId) return s;
  target.poisonedByPlayerId = null;
  damageUnit(s, target, 1, 'Яд');
  return s;
}

export function rollDoorUnlock(state: GameState, unitId: string): GameState {
  const s = cloneState(state);
  const unit = getUnit(s, unitId);
  if (!unit || !isInsideBoard(unit.pos)) return s;
  const cell = s.grid[unit.pos.r][unit.pos.c];
  if (!cell.revealed || cell.type !== 'door') return s;
  const roll = rollD6();
  s.turn.lastDiceRoll = roll;
  unit.doorTurnsLeft = roll;
  unit.doorKeyPos = { ...unit.pos };
  setFx(s, 'dice', unit.pos, String(roll));
  addLog(s, `${unit.name} бросает 1к6 у закрытой двери: нужно ${roll} ход(ов), чтобы открыть проход.`, getPlayer(s, unit.playerId)?.color);
  return s;
}

export function performSellSoul(state: GameState, unitId: string): GameState {
  const s = cloneState(state);
  if (getCurrentPlayer(s).crystalActive) {
    addLog(s, `Во время «Кристальной комнаты» продавать душу нельзя!`, getCurrentPlayer(s).color);
    return s;
  }
  const unit = getUnit(s, unitId);
  if (!unit || unit.kind === 'goblin' || unit.kind === 'rat' || !isInsideBoard(unit.pos)) return s;
  const cell = s.grid[unit.pos.r][unit.pos.c];
  if (!cell.revealed || cell.type !== 'devil' || cell.devilUsed) return s;

  const player = getPlayer(s, unit.playerId)!;
  // Drop items
  for (const item of unit.items) cell.artifacts.push(item);
  unit.items = [];
  unit.alive = false;
  unit.soulSold = true;
  cell.devilUsed = true;
  player.devilBonusPoints += 3;
  setFx(s, 'death', unit.pos);
  addLog(s, `${unit.name} продал(а) душу Дьяволу! ${player.name} получает +3 ПО. Герой выбыл навсегда.`, player.color);
  return s;
}

export function openHireGoblinDialog(state: GameState, unitId: string): GameState {
  const s = cloneState(state);
  const unit = getUnit(s, unitId);
  if (!unit || !isInsideBoard(unit.pos)) return s;
  if (s.goblinNeutral.hiredByPlayerId) return s;
  const cell = s.grid[unit.pos.r][unit.pos.c];
  if (!cell.revealed || cell.type !== 'goblin') return s;

  const options: { ownerUnitId: string; artifact: ArtifactInstance }[] = [];
  for (const item of unit.items) {
    if (!item.consumed && ARTIFACT_CATALOG[item.type].canGiveToGoblin) {
      options.push({ ownerUnitId: unit.id, artifact: { ...item } });
    }
  }
  if (options.length === 0) {
    addLog(s, `Для найма гоблина нужен любой артефакт (кроме Карты подземелья и Драконьего сердца).`);
    return s;
  }

  s.pendingChoice = {
    kind: 'goblin_hire',
    unitId: unit.id,
    artifactOptions: options,
    title: 'Нанять гоблина',
    description: 'Отдайте 1 артефакт, чтобы гоблин присоединился к вашей команде (артефакт выйдет из игры).',
  };
  return s;
}

export function performToggleMountHorse(state: GameState, unitId: string): GameState {
  const s = cloneState(state);
  const unit = getUnit(s, unitId);
  if (!unit || !s.horse.discovered) return s;

  if (unit.ridingHorse) {
    unit.ridingHorse = false;
    s.horse.riderIds = s.horse.riderIds.filter((id) => id !== unit.id);
    addLog(s, `${unit.name} спешился(лась) с лошади.`, getPlayer(s, unit.playerId)?.color);
    return s;
  }

  if (!isSamePos(unit.pos, s.horse.pos)) return s;
  const maxRiders = s.horse.hasCart ? 2 : 1;
  if (s.horse.riderIds.length >= maxRiders) {
    addLog(s, `На лошади нет свободного места!`);
    return s;
  }
  unit.ridingHorse = true;
  s.horse.riderIds.push(unit.id);
  s.turn.movesRemaining += 1;
  addLog(s, `${unit.name} садится на призрачную лошадь «Валькирия» (+1 скорость, нельзя открывать клетки).`, getPlayer(s, unit.playerId)?.color);
  return s;
}

export function performAttachCart(state: GameState, unitId: string): GameState {
  const s = cloneState(state);
  const unit = getUnit(s, unitId);
  if (!unit || !unit.ridingHorse || !s.horse.cartDiscovered || s.horse.hasCart) return s;
  if (!s.horse.cartPos || !isSamePos(unit.pos, s.horse.cartPos)) return s;
  s.horse.hasCart = true;
  s.horse.cartPos = { ...s.horse.pos };
  addLog(s, `${unit.name} прицепил(а) телегу к лошади!`, getPlayer(s, unit.playerId)?.color);
  return s;
}

export function resolvePendingChoice(state: GameState, payload: { pos?: Pos; unitId?: string; artifactId?: string; mode?: 'move' | 'enemy_art'; cancel?: boolean }): GameState {
  const s = cloneState(state);
  const ch = s.pendingChoice;
  if (!ch) return s;

  if (payload.cancel) {
    // Only optional artifact target pickers and optional portal teleport can be cancelled; board traps are mandatory!
    if (ch.kind === 'portal') {
      const pUnit = getUnit(s, ch.unitId);
      const pOwner = pUnit ? getPlayer(s, pUnit.playerId) : null;
      if (pUnit) {
        addLog(s, `${pUnit.name} остаётся на клетке с порталом (для повторной телепортации сначала сойдите и зайдите снова).`, pOwner?.color);
      }
      s.pendingChoice = null;
      return s;
    }
    if (
      ch.kind === 'tapok_trolls' ||
      ch.kind === 'medusa_target' ||
      ch.kind === 'poison_target' ||
      ch.kind === 'chest_target' ||
      ch.kind === 'crown_move_select'
    ) {
      s.pendingChoice = null;
    }
    return s;
  }

  const unit = getUnit(s, ch.unitId);
  const player = unit ? getPlayer(s, unit.playerId) : null;

  if (ch.kind === 'portal' && payload.pos && unit) {
    if (!ch.options.some((p) => isSamePos(p, payload.pos!))) return s;
    unit.pos = { ...payload.pos };
    if (unit.ridingHorse) {
      s.horse.pos = { ...payload.pos };
      if (s.horse.hasCart) s.horse.cartPos = { ...payload.pos };
      for (const rid of s.horse.riderIds) {
        const rUnit = getUnit(s, rid);
        if (rUnit) rUnit.pos = { ...payload.pos };
      }
    }
    s.pendingChoice = null;
    setFx(s, 'portal', payload.pos);
    addLog(
      s,
      `${unit.name} телепортируется через портал в (${payload.pos.c + 1}, ${payload.pos.r + 1}). Чтобы телепортироваться снова, сойдите с портала и зайдите заново.`,
      player?.color
    );
    checkAutoVictory(s);
    return s;
  }

  if ((ch.kind === 'boulder' || ch.kind === 'sign' || ch.kind === 'book_teleport') && payload.pos && unit) {
    if (!ch.options.some((p) => isSamePos(p, payload.pos!))) return s;
    const prev = { ...unit.pos };
    unit.pos = { ...payload.pos };
    if (unit.ridingHorse) s.horse.pos = { ...payload.pos };
    s.pendingChoice = null;
    setFx(s, 'flip', payload.pos);
    addLog(s, `${unit.name} перемещается в (${payload.pos.c + 1}, ${payload.pos.r + 1}).`, player?.color);
    if (isInsideBoard(payload.pos)) {
      const targetWasClosed = !s.grid[payload.pos.r][payload.pos.c].revealed;
      flipCellIfClosed(s, payload.pos, unit.name, player?.color);
      strikeEnemiesOnArrival(s, unit);
      resolveCellEffect(s, unit, prev, 1, targetWasClosed);
    }
    checkAutoVictory(s);
    return s;
  }

  if (ch.kind === 'control_swap' && payload.pos) {
    if (!ch.validPositions.some((p) => isSamePos(p, payload.pos!))) return s;
    if (!ch.firstPos) {
      ch.firstPos = { ...payload.pos };
      ch.description = 'Теперь выберите вторую клетку для обмена.';
      return s;
    }
    if (isSamePos(ch.firstPos, payload.pos)) return s;
    const a = s.grid[ch.firstPos.r][ch.firstPos.c];
    const b = s.grid[payload.pos.r][payload.pos.c];
    const tmpType = a.type;
    const tmpRot = a.rotation;
    const tmpGold = a.isGold;
    const tmpHp = a.monsterHp;
    const tmpMaxHp = a.monsterMaxHp;
    a.type = b.type;
    a.rotation = b.rotation;
    a.isGold = b.isGold;
    a.monsterHp = b.monsterHp;
    a.monsterMaxHp = b.monsterMaxHp;
    b.type = tmpType;
    b.rotation = tmpRot;
    b.isGold = tmpGold;
    b.monsterHp = tmpHp;
    b.monsterMaxHp = tmpMaxHp;
    s.pendingChoice = null;
    setFx(s, 'portal', payload.pos);
    addLog(s, `«Центр управления»: две открытые клетки поменялись местами!`);
    return s;
  }

  if (ch.kind === 'map_reveal' && payload.pos) {
    const cell = s.grid[payload.pos.r][payload.pos.c];
    if (cell.revealed) return s;
    flipCellIfClosed(s, payload.pos, 'Карта подземелья', player?.color);
    ch.remaining -= 1;
    ch.revealedIds.push(cell.id);
    if (ch.remaining <= 0) {
      s.pendingChoice = null;
    } else {
      ch.description = `Осталось открыть клеток: ${ch.remaining}.`;
    }
    checkAutoVictory(s);
    return s;
  }

  if (ch.kind === 'save_place' && payload.pos && unit) {
    unit.savePos = { ...payload.pos };
    unit.saveTurnsLeft = 4;
    s.pendingChoice = null;
    setFx(s, 'magic', payload.pos);
    addLog(s, `${unit.name} ставит «Место сохранения» (возврат через 4 хода).`, player?.color);
    return s;
  }

  if (ch.kind === 'tapok_trolls' && payload.pos && unit) {
    const cell = s.grid[payload.pos.r][payload.pos.c];
    if (cell.revealed && cell.type === 'trolls') {
      replaceCellWithEmpty(s, payload.pos);
      unit.items = unit.items.filter((i) => i.id !== ch.artifactId);
      setFx(s, 'hit', payload.pos);
      addLog(s, `${unit.name} уничтожает троллей-громил «Тапком бесконечности»!`, player?.color);
    }
    s.pendingChoice = null;
    return s;
  }

  if (ch.kind === 'medusa_target' && payload.unitId && unit) {
    const target = getUnit(s, payload.unitId);
    if (!target || !ch.targetUnitIds.includes(target.id)) return s;
    target.petrifiedTurns = 3;
    unit.items = unit.items.filter((i) => i.id !== ch.artifactId);
    s.pendingChoice = null;
    setFx(s, 'magic', target.pos);
    addLog(s, `«Портрет Медузы»: ${target.name} окаменел(а) на 3 хода!`, player?.color);
    return s;
  }

  if (ch.kind === 'poison_target' && payload.unitId && unit) {
    const target = getUnit(s, payload.unitId);
    if (!target || !ch.targetUnitIds.includes(target.id)) return s;
    target.poisonedByPlayerId = unit.playerId;
    unit.items = unit.items.filter((i) => i.id !== ch.artifactId);
    s.pendingChoice = null;
    setFx(s, 'magic', target.pos);
    addLog(s, `«Отравляющий посох»: ${target.name} отравлен(а)!`, player?.color);
    return s;
  }

  if (ch.kind === 'chest_target' && payload.unitId && unit) {
    const goblin = getUnit(s, payload.unitId);
    if (!goblin || !ch.targetUnitIds.includes(goblin.id)) return s;
    goblin.playerId = unit.playerId;
    goblin.name = `${TEAM_META[player!.color].name} гоблин`;
    s.goblinNeutral.hiredByPlayerId = unit.playerId;
    unit.items = unit.items.filter((i) => i.id !== ch.artifactId);
    s.pendingChoice = null;
    setFx(s, 'pickup', goblin.pos);
    addLog(s, `${unit.name} переманивает гоблина на свою сторону!`, player?.color);
    return s;
  }

  if (ch.kind === 'goblin_hire' && payload.artifactId && unit) {
    const chosen = ch.artifactOptions.find((o) => o.artifact.id === payload.artifactId);
    if (!chosen) return s;
    unit.items = unit.items.filter((i) => i.id !== chosen.artifact.id);
    s.goblinNeutral.hiredByPlayerId = unit.playerId;
    const cell = s.grid[unit.pos.r][unit.pos.c];
    cell.goblinHired = true;
    const goblinUnit: UnitState = {
      id: nextId(s, 'goblin'),
      kind: 'goblin',
      playerId: unit.playerId,
      name: `${TEAM_META[player!.color].name} гоблин`,
      pos: { ...unit.pos },
      hp: 1,
      maxHp: 1,
      alive: true,
      soulSold: false,
      armorEquipped: false,
      items: [],
      trialProgress: 0,
      wallsWarning: false,
      runesTurns: 0,
      wineSkip: 0,
      doorTurnsLeft: 0,
      doorKeyPos: null,
      petrifiedTurns: 0,
      poisonedByPlayerId: null,
      cloakTurns: 0,
      savePos: null,
      saveTurnsLeft: 0,
      bookDamageTurns: 0,
      bookSpeedTurns: 0,
      ratTurnsLeft: 0,
      ridingHorse: false,
    };
    s.units.push(goblinUnit);
    s.pendingChoice = null;
    setFx(s, 'pickup', unit.pos);
    addLog(s, `${player!.name} нанял(а) гоблина за «${ARTIFACT_CATALOG[chosen.artifact.type].name}» (артефакт выбыл из игры).`, player?.color);
    return s;
  }

  if (ch.kind === 'pickup_item' && payload.artifactId) {
    return performPickupArtifact(s, ch.unitId, payload.artifactId);
  }

  if (ch.kind === 'crown_mode') {
    if (payload.mode === 'enemy_art') {
      s.pendingChoice = {
        kind: 'crown_enemy_artifact',
        unitId: ch.unitId,
        artifactId: ch.artifactId,
        title: 'Корона разума: чужой артефакт',
        description: 'Выберите артефакт в руках вражеского приключенца, чтобы уничтожить его.',
      };
      return s;
    }
    if (payload.mode === 'move') {
      s.pendingChoice = {
        kind: 'crown_move_select',
        unitId: ch.unitId,
        artifactId: ch.artifactId,
        selectedTargetUnitId: null,
        title: 'Корона разума: выбор героя',
        description: 'Нажмите на любого героя на карте — вы сделаете за него полноценный ход (со всей скоростью и атакой).',
      };
      return s;
    }
  }

  if (ch.kind === 'crown_enemy_artifact' && payload.unitId && payload.artifactId && unit) {
    const enemy = getUnit(s, payload.unitId);
    const art = enemy?.items.find((i) => i.id === payload.artifactId);
    if (!enemy || !art) return s;
    if (enemy.playerId === unit.playerId) return s;
    enemy.items = enemy.items.filter((i) => i.id !== art.id);
    unit.items = unit.items.filter((i) => i.id !== ch.artifactId);
    s.pendingChoice = null;
    setFx(s, 'magic', enemy.pos);
    addLog(s, `«Корона разума» уничтожает «${ARTIFACT_CATALOG[art.type].name}» в руках ${enemy.name}!`, player?.color);
    return s;
  }

  if (ch.kind === 'crown_move_select' && unit && payload.unitId) {
    const target = getUnit(s, payload.unitId);
    if (!target || !target.alive) return s;
    if (target.petrifiedTurns > 0 || target.wineSkip > 0) {
      addLog(s, `${target.name} сейчас не может двигаться (окаменение или винный погреб). Выберите другого героя.`, player?.color);
      return s;
    }
    const targetSpeed = getHeroSpeed(s, target);
    // Save Crown owner's turn state so control returns cleanly after the mind-controlled unit finishes
    s.turn.crownReturn = {
      ownerUnitId: unit.id,
      movesRemaining: s.turn.movesRemaining,
      hasActed: s.turn.hasActed,
      attackUsed: s.turn.attackUsed,
      lockedUnitId: s.turn.lockedUnitId,
      controlledUnitId: target.id,
    };
    unit.items = unit.items.filter((i) => i.id !== ch.artifactId);
    s.pendingChoice = null;
    s.turn.selectedUnitId = target.id;
    s.turn.lockedUnitId = target.id;
    s.turn.movesRemaining = targetSpeed;
    s.turn.hasActed = false;
    s.turn.attackUsed = false;
    setFx(s, 'magic', target.pos);
    addLog(
      s,
      `«Корона разума»: ${player?.name ?? 'игрок'} полностью управляет ${target.name} на этот ход (шагов: ${targetSpeed})!`,
      player?.color
    );
    return s;
  }

  return s;
}

// --- Dragon & Miniboss logic ---

function distanceForDragon(state: GameState, unit: UnitState): number {
  const dr = Math.abs(unit.pos.r - state.dragon.pos.r);
  const dc = Math.abs(unit.pos.c - state.dragon.pos.c);
  if (isUnitInTent(state, unit)) return 4;
  return dr + dc;
}

function isUnitVisibleToDragon(state: GameState, unit: UnitState): boolean {
  if (!unit.alive || unit.cloakTurns > 0 || isOnAnyBase(state, unit.pos) || isUnitInTent(state, unit)) return false;
  const dr = Math.abs(unit.pos.r - state.dragon.pos.r);
  const dc = Math.abs(unit.pos.c - state.dragon.pos.c);
  if (dr === 0 || dc === 0) return dr + dc <= 3; // straight line 3
  return dr + dc <= 2; // with diagonal -> 2
}

export function getDragonLegalMoves(state: GameState): Pos[] {
  if (!state.dragon.spawned || !state.dragon.alive) return [];
  if (state.phase === 'DRAGON_TURN' && state.turn.dragonMoveDone) return [];
  const moves: Pos[] = [];
  const around: Pos[] = (['N', 'E', 'S', 'W'] as Direction[]).map((d) => getStepPos(state.dragon.pos, d));
  if (state.diagonalBeta) {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) around.push({ r: state.dragon.pos.r + dr, c: state.dragon.pos.c + dc });
  }
  for (const p of around) {
    if (!isInsideBoard(p)) continue;
    // Dragon cannot open closed cells
    if (!state.grid[p.r][p.c].revealed) continue;
    moves.push(p);
  }
  return moves;
}

export function getDragonAttackTargets(state: GameState): UnitState[] {
  if (!state.dragon.spawned || !state.dragon.alive) return [];
  if (state.phase === 'DRAGON_TURN' && state.turn.dragonAttackDone) return [];
  return state.units.filter((u) => {
    if (!u.alive || u.cloakTurns > 0 || isOnAnyBase(state, u.pos) || isUnitInTent(state, u)) return false;
    const dr = Math.abs(u.pos.r - state.dragon.pos.r);
    const dc = Math.abs(u.pos.c - state.dragon.pos.c);
    return (dr === 0 || dc === 0) && dr + dc <= 2;
  });
}

function autoAttackMinibosses(state: GameState, movedPlayerId: string) {
  const alreadyHit = new Set(state.turn.minibossHitKeys ?? []);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = state.grid[r][c];
      if (!cell.revealed || (cell.type !== 'ghost' && cell.type !== 'fire_elemental') || (cell.monsterHp ?? 0) <= 0) {
        continue;
      }
      const candidates = state.units.filter((u) => {
        if (!u.alive || u.playerId !== movedPlayerId || u.cloakTurns > 0 || isOnAnyBase(state, u.pos) || isUnitInTent(state, u)) {
          return false;
        }
        if (alreadyHit.has(`${r},${c}:${u.id}`)) return false;
        const dr = Math.abs(u.pos.r - r);
        const dc = Math.abs(u.pos.c - c);
        return (dr === 0 || dc === 0) && dr + dc <= 1;
      });
      if (candidates.length > 0) {
        candidates.sort(
          (a, b) =>
            Math.abs(a.pos.r - r) + Math.abs(a.pos.c - c) - (Math.abs(b.pos.r - r) + Math.abs(b.pos.c - c))
        );
        const victim = candidates[0];
        alreadyHit.add(`${r},${c}:${victim.id}`);
        addLog(state, `«${CELL_CATALOG[cell.type].name}» автоматически атакует ${victim.name}!`, getPlayer(state, victim.playerId)?.color);
        damageUnit(state, victim, 1, CELL_CATALOG[cell.type].name, {
          from: { r, c },
          style: cell.type === 'ghost' ? 'wind' : 'fire',
        });
      }
    }
  }
}

export function performDragonMove(state: GameState, to: Pos): GameState {
  const s = cloneState(state);
  if (s.phase !== 'DRAGON_TURN' || s.turn.dragonMoveDone) return s;
  const moves = getDragonLegalMoves(s);
  if (!moves.some((p) => isSamePos(p, to))) return s;

  s.dragon.pos = { ...to };
  s.turn.dragonMoveDone = true;
  setFx(s, 'hit', to);
  addLog(s, `Дракон перемещается в (${to.c + 1}, ${to.r + 1}).`);

  // Dragon destroys bridge under him!
  const cell = s.grid[to.r][to.c];
  if (cell.revealed && cell.type === 'bridge') {
    cell.type = 'bridge_broken';
    if (s.spareBrokenBridgeLeft > 0) s.spareBrokenBridgeLeft -= 1;
    addLog(s, `Дракон разрушает мост! Клетка заменена на «Сломанный мост».`);
  }

  // Keep DRAGON_TURN open if dragon can still attack in the same turn!
  const canStillAttack = !s.turn.dragonAttackDone && getDragonAttackTargets(s).length > 0;
  if (canStillAttack) {
    return s;
  }

  return finishDragonTurn(s);
}

export function performDragonAttack(state: GameState, targetUnitId: string): GameState {
  const s = cloneState(state);
  if (s.phase !== 'DRAGON_TURN' || s.turn.dragonAttackDone) return s;
  const targets = getDragonAttackTargets(s);
  const target = targets.find((t) => t.id === targetUnitId);
  if (!target) return s;

  damageAllAt(s, target.pos, null, 1, 'Дракон', { from: s.dragon.pos, style: 'fire' });
  s.turn.dragonAttackDone = true;

  // Дракон может просто атаковать: после атаки ход дракона заканчивается
  return finishDragonTurn(s);
}

export function finishDragonTurn(state: GameState): GameState {
  const s = cloneState(state);
  s.phase = 'PLAYING';
  s.turn.dragonTriggerPlayerId = null;
  s.turn.dragonControllerPlayerId = null;
  s.turn.dragonActionDone = false;
  s.turn.dragonMoveDone = false;
  s.turn.dragonAttackDone = false;
  advanceToNextPlayer(s);
  return s;
}

function advanceToNextPlayer(s: GameState) {
  const activeCount = s.players.filter((p) => !p.surrendered).length;
  if (activeCount === 0) return;

  let nextIdx = (s.turn.playerIndex + 1) % s.players.length;
  let guard = 0;
  while (guard < s.players.length + 2) {
    const p = s.players[nextIdx];
    if (p.surrendered) {
      nextIdx = (nextIdx + 1) % s.players.length;
      guard++;
      continue;
    }
    if (p.skipNextTurn) {
      p.skipNextTurn = false;
      addLog(s, `${p.name} пропускает ход (эффект «Сломанное время»).`, p.color);
      nextIdx = (nextIdx + 1) % s.players.length;
      guard++;
      continue;
    }
    break;
  }

  s.turnNumber += 1;
  s.turn.playerIndex = nextIdx;
  s.turn.selectedUnitId = null;
  s.turn.lockedUnitId = null;
  s.turn.movesRemaining = 1;
  s.turn.hasActed = false;
  s.turn.isBonusTurn = false;
  s.turn.isRatTurn = false;
  s.turn.attackUsed = false;
  s.turn.minibossHitKeys = [];
  s.turn.prevPosBeforeMove = {};
  s.players[nextIdx].activatedArtifactThisTurn = false;
}

export function selectUnit(state: GameState, unitId: string | null): GameState {
  const s = cloneState(state);
  if (!unitId) {
    if (!s.turn.lockedUnitId) s.turn.selectedUnitId = null;
    return s;
  }
  const unit = getUnit(s, unitId);
  if (!unit) return s;

  // If locked to another unit already moved this turn, keep selection locked
  if (s.turn.lockedUnitId && s.turn.lockedUnitId !== unitId) {
    return s;
  }

  const allowedOwner = getControlledPlayerId(s);
  if (unit.playerId !== allowedOwner) return s;
  if (s.turn.isRatTurn && unit.kind !== 'rat') return s;
  if (!s.turn.isRatTurn && unit.kind === 'rat') return s;

  s.turn.selectedUnitId = unit.id;
  if (!s.turn.hasActed && !s.turn.lockedUnitId) {
    s.turn.movesRemaining = getHeroSpeed(s, unit);
  }
  return s;
}

export function endTurn(state: GameState): GameState {
  const s = cloneState(state);
  if (s.phase !== 'PLAYING' || s.pendingChoice) return s;

  const acting = getCurrentPlayer(s);

  // Active Crystal Room mutual swap round!
  if (s.turn.crystalResume) {
    acting.crystalActive = false;
    acting.controlledOwnerId = null;

    if (s.turn.crystalQueue && s.turn.crystalQueue.length > 0) {
      const nextEntry = s.turn.crystalQueue.shift()!;
      const nextActorIdx = s.players.findIndex((p) => p.id === nextEntry.actorPlayerId);
      const nextActor = s.players[nextActorIdx];
      const nextTarget = getPlayer(s, nextEntry.targetOwnerId)!;
      s.turn.playerIndex = nextActorIdx;
      nextActor.crystalActive = true;
      nextActor.controlledOwnerId = nextTarget.id;
      nextActor.activatedArtifactThisTurn = false;
      s.turn.selectedUnitId = null;
      s.turn.lockedUnitId = null;
      s.turn.movesRemaining = 1;
      s.turn.hasActed = false;
      s.turn.attackUsed = false;
      addLog(s, `«Кристальная комната»: теперь ${nextActor.name} ходит за ${nextTarget.name} (без активации артефактов).`, nextActor.color);
      return s;
    }

    // All players have finished playing for each other — resume triggering unit if it had steps left!
    const resume = s.turn.crystalResume;
    s.turn.crystalResume = null;
    s.turn.crystalQueue = [];
    const resumeUnit = getUnit(s, resume.triggerUnitId);
    if (resume.movesRemaining > 0 && resumeUnit && resumeUnit.alive) {
      s.turn.playerIndex = resume.triggerPlayerIndex;
      s.turn.selectedUnitId = resumeUnit.id;
      s.turn.lockedUnitId = resumeUnit.id;
      s.turn.movesRemaining = resume.movesRemaining;
      s.turn.hasActed = true;
      s.turn.attackUsed = false;
      addLog(
        s,
        `Раунд «Кристальной комнаты» завершён! ${resumeUnit.name} продолжает свой ход (осталось шагов: ${resume.movesRemaining}).`,
        s.players[resume.triggerPlayerIndex].color
      );
      return s;
    }

    // Triggering unit had no steps left -> advance normally from triggering player
    s.turn.playerIndex = resume.triggerPlayerIndex;
    advanceToNextPlayer(s);
    return s;
  }

  // Return control to the Crown of Mind Control user after finishing the controlled unit's full turn
  if (s.turn.crownReturn) {
    const ret = s.turn.crownReturn;
    s.turn.crownReturn = null;
    const ownerUnit = getUnit(s, ret.ownerUnitId);
    s.turn.selectedUnitId = ownerUnit && ownerUnit.alive ? ownerUnit.id : null;
    s.turn.lockedUnitId = ret.lockedUnitId;
    s.turn.movesRemaining = ret.movesRemaining;
    s.turn.hasActed = ret.hasActed;
    s.turn.attackUsed = ret.attackUsed;
    addLog(s, `«Корона разума» завершила действие — управление вернулось к команде «${acting.name}».`, acting.color);
    return s;
  }

  // Check if time_good gave extra turn to same hero
  if (s.turn.pendingExtraTurnUnitId) {
    const uid = s.turn.pendingExtraTurnUnitId;
    const bonusUnit = getUnit(s, uid);
    s.turn.pendingExtraTurnUnitId = null;
    if (bonusUnit) {
      s.turn.selectedUnitId = uid;
      s.turn.lockedUnitId = uid;
      s.turn.hasActed = false;
      s.turn.attackUsed = false;
      s.turn.isBonusTurn = true;
      s.turn.movesRemaining = getHeroSpeed(s, bonusUnit);
      addLog(s, `Дополнительный ход за ${bonusUnit.name}!`, acting.color);
      return s;
    }
  }

  // Check if summoned rat gets its extra turn
  const ratUnit = s.units.find((u) => u.alive && u.kind === 'rat' && u.playerId === acting.id);
  if (!s.turn.isRatTurn && (s.turn.pendingRatTurn || ratUnit)) {
    s.turn.pendingRatTurn = false;
    if (ratUnit) {
      s.turn.isRatTurn = true;
      s.turn.selectedUnitId = ratUnit.id;
      s.turn.lockedUnitId = ratUnit.id;
      s.turn.hasActed = false;
      s.turn.attackUsed = false;
      s.turn.movesRemaining = getHeroSpeed(s, ratUnit);
      addLog(s, `Дополнительный ход крысы (${ratUnit.name})!`, acting.color);
      return s;
    }
  }

  // Tick end-of-turn timers for acting player's units
  const ownerId = getControlledPlayerId(s);
  for (const unit of s.units) {
    if (!unit.alive) continue;

    // Petrification ticks down at end of owner's turn
    if (unit.playerId === acting.id && unit.petrifiedTurns > 0) {
      unit.petrifiedTurns -= 1;
    }

    if (unit.playerId !== ownerId) continue;

    // Walls: if still warning at end of turn -> back to base!
    if (unit.wallsWarning && unit.id !== s.turn.lockedUnitId) {
      // Wait: if player moved ANOTHER hero and left this hero in walls, send to base only on that hero's next turn or end of team turn?
      // Rule: "в следующем ходу обязательно покиньте клетку" -> send if still on walls cell after turn!
      sendUnitToBase(s, unit, true, 'сужающиеся стены');
    }

    // Runes: increment turns standing on runes
    if (isInsideBoard(unit.pos) && s.grid[unit.pos.r][unit.pos.c].type === 'runes' && unit.kind !== 'rat') {
      if (unit.runesTurns >= 2) {
        sendUnitToBase(s, unit, false, 'возвращающие руны');
      } else {
        unit.runesTurns += 1;
      }
    }

    // Wine skip expires after skipping
    if (unit.wineSkip > 0 && unit.id !== s.turn.lockedUnitId) {
      unit.wineSkip -= 1;
    }

    // Door unlock countdown
    if (unit.doorTurnsLeft > 0) {
      unit.doorTurnsLeft -= 1;
      if (unit.doorTurnsLeft === 0) {
        addLog(s, `${unit.name} подобрал(а) ключ к закрытой двери — можно проходить!`, acting.color);
      }
    }

    // Cloak countdown
    if (unit.cloakTurns > 0) unit.cloakTurns -= 1;

    // Book buffs
    if (unit.bookDamageTurns > 0) unit.bookDamageTurns -= 1;
    if (unit.bookSpeedTurns > 0) unit.bookSpeedTurns -= 1;

    // Save marker countdown
    if (unit.saveTurnsLeft > 0 && unit.savePos) {
      unit.saveTurnsLeft -= 1;
      if (unit.saveTurnsLeft === 0) {
        unit.pos = { ...unit.savePos };
        unit.savePos = null;
        setFx(s, 'portal', unit.pos);
        addLog(s, `«Место сохранения» возвращает ${unit.name} на метку!`, acting.color);
      }
    }

    // Rat expiry
    if (unit.kind === 'rat') {
      unit.ratTurnsLeft -= 1;
      if (unit.ratTurnsLeft <= 0) {
        // Drop rat items onto cell
        if (isInsideBoard(unit.pos)) {
          for (const item of unit.items) s.grid[unit.pos.r][unit.pos.c].artifacts.push(item);
        }
        unit.items = [];
        unit.alive = false;
        addLog(s, `Призванная крыса исчезла (прошло 3 хода).`, acting.color);
      }
    }

    // Activated artifacts become ready next turn and tick down max 3 turns
    for (const art of unit.items) {
      if (art.activatedByUnitId === unit.id && !art.consumed) {
        if (!art.activatedReady) {
          art.activatedReady = true;
        } else {
          art.activationTurnsLeft -= 1;
          if (art.activationTurnsLeft <= 0) {
            art.consumed = true;
            addLog(s, `Действие «${ARTIFACT_CATALOG[art.type].name}» истекло (3 хода).`, acting.color);
          }
        }
      }
    }
    unit.items = unit.items.filter((i) => !i.consumed);
  }

  // Clear crystal room after the turn ends
  if (acting.crystalActive) {
    acting.crystalActive = false;
    acting.controlledOwnerId = null;
  }

  // Minibosses auto-attack nearest enemy within 2 straight after that player's turn
  autoAttackMinibosses(s, acting.id);

  // Check end game
  if (checkAutoVictory(s)) return s;

  // Check if Dragon triggers immediately after this player's turn!
  if (s.dragon.spawned && s.dragon.alive) {
    const visibleEnemies = s.units.filter((u) => isUnitVisibleToDragon(s, u));
    const engagedVisible = visibleEnemies.filter((u) => u.playerId === acting.id);
    if (engagedVisible.length > 0 || (s.dragon.engagedPlayerId === acting.id && visibleEnemies.length > 0)) {
      // Find closest visible enemy
      const minDist = Math.min(...visibleEnemies.map((u) => distanceForDragon(s, u)));
      let closest = visibleEnemies.filter((u) => distanceForDragon(s, u) === minDist);
      if (closest.length > 1) {
        const tieRolls = closest.map((u) => ({ u, r: rollD6() }));
        tieRolls.sort((a, b) => b.r - a.r);
        closest = [tieRolls[0].u];
        addLog(s, `Равная дистанция до дракона — бросок 1к6 выбрал целью ${closest[0].name}.`);
      }
      const targetEnemy = closest[0];
      if (targetEnemy.playerId === acting.id) {
        const opponents = s.players.filter((p) => !p.surrendered && p.id !== targetEnemy.playerId);
        if (opponents.length > 0) {
          const ctrlPlayer = opponents[s.dragon.controllerIndex % opponents.length];
          s.dragon.controllerIndex = (s.dragon.controllerIndex + 1) % opponents.length;
          s.dragon.engagedPlayerId = targetEnemy.playerId;
          s.phase = 'DRAGON_TURN';
          s.turn.dragonTriggerPlayerId = acting.id;
          s.turn.dragonControllerPlayerId = ctrlPlayer.id;
          s.turn.dragonMoveDone = false;
          s.turn.dragonAttackDone = false;
          addLog(s, `Ход Дракона! Управляет: ${ctrlPlayer.name} (шаг и атака, мешает ${acting.name}).`, ctrlPlayer.color);
          return s;
        }
      }
    } else if (visibleEnemies.length === 0 && !isSamePos(s.dragon.pos, s.dragon.lairPos)) {
      // Auto-step dragon 1 tile back toward lair along open tiles!
      const moves = getDragonLegalMoves(s);
      if (moves.length > 0) {
        moves.sort(
          (a, b) =>
            Math.abs(a.r - s.dragon.lairPos.r) + Math.abs(a.c - s.dragon.lairPos.c) -
            (Math.abs(b.r - s.dragon.lairPos.r) + Math.abs(b.c - s.dragon.lairPos.c))
        );
        const step = moves[0];
        s.dragon.pos = { ...step };
        if (s.grid[step.r][step.c].type === 'bridge') {
          s.grid[step.r][step.c].type = 'bridge_broken';
          addLog(s, `Возвращаясь в логово, дракон ломает мост!`);
        } else {
          addLog(s, `Дракон возвращается в логово (${step.c + 1}, ${step.r + 1}).`);
        }
      }
    }
  }

  advanceToNextPlayer(s);
  return s;
}

export function undoLastTurn(state: GameState): GameState {
  if (state.undoStack.length === 0) return state;
  const remaining = [...state.undoStack];
  const snap = remaining.pop()!;
  const restored = JSON.parse(snap.serializedState) as GameState;
  restored.undoStack = remaining;
  addLog(restored, `Отменён последний ход: «${snap.label}».`);
  return restored;
}

export function computePlayerScore(player: PlayerState): { score: number; uniqueArtifacts: number; breakdown: { name: string; vp: number; type: ArtifactType }[] } {
  const breakdown = player.deliveredArtifacts.map((a) => ({
    name: ARTIFACT_CATALOG[a.type].name,
    vp: ARTIFACT_CATALOG[a.type].vp,
    type: a.type,
  }));
  const artSum = breakdown.reduce((acc, b) => acc + b.vp, 0);
  const uniqueSet = new Set(player.deliveredArtifacts.map((a) => a.type));
  return {
    score: artSum + player.devilBonusPoints,
    uniqueArtifacts: uniqueSet.size,
    breakdown,
  };
}

function finalizeWinners(state: GameState, reason: 'victory' | 'mutual' | 'surrender') {
  state.phase = 'GAME_OVER';
  state.endReason = reason;
  state.pendingChoice = null;

  const eligible = state.players.filter((p) => !p.surrendered);
  const ranked = (eligible.length > 0 ? eligible : state.players).map((p) => ({
    p,
    ...computePlayerScore(p),
  }));
  ranked.sort((a, b) => b.score - a.score || b.uniqueArtifacts - a.uniqueArtifacts);

  const topScore = ranked[0].score;
  let tied = ranked.filter((r) => r.score === topScore);
  state.tieBreakNote = null;

  if (tied.length > 1) {
    const topUnique = Math.max(...tied.map((r) => r.uniqueArtifacts));
    tied = tied.filter((r) => r.uniqueArtifacts === topUnique);
    if (tied.length === 1) {
      state.tieBreakNote = `Победитель определён по числу разных доставленных артефактов (${topUnique}).`;
    } else {
      const rolls = tied.map((r) => ({ r, roll: rollD6() }));
      rolls.sort((a, b) => b.roll - a.roll);
      tied = [rolls[0].r];
      state.tieBreakNote = `Ничья по очкам и артефактам — бросок 1к6: ${rolls.map((x) => `${x.r.p.name}: ${x.roll}`).join(', ')}.`;
    }
  }

  state.winnerIds = tied.map((t) => t.p.id);
}

export function checkAutoVictory(state: GameState): boolean {
  if (state.phase === 'GAME_OVER') return true;

  // Condition 1: all 121 cells revealed
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!state.grid[r][c].revealed) return false;
    }
  }
  // Condition 2: dragon dead
  if (state.dragon.alive) return false;
  // Condition 3: no unactivated unconsumed artifacts on board or held by units
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (state.grid[r][c].artifacts.some((a) => !a.consumed && !a.activatedByPlayerId)) return false;
    }
  }
  for (const u of state.units) {
    if (u.alive && u.items.some((a) => !a.consumed && !a.activatedByPlayerId)) return false;
  }

  finalizeWinners(state, 'victory');
  addLog(state, `Все клетки открыты, дракон побеждён, артефакты доставлены — конец игры!`);
  return true;
}

export function endGameByAgreement(state: GameState): GameState {
  const s = cloneState(state);
  finalizeWinners(s, 'mutual');
  addLog(s, `Игроки завершили партию по общему согласию.`);
  return s;
}

export function surrenderPlayer(state: GameState, playerId: string): GameState {
  const s = cloneState(state);
  const p = getPlayer(s, playerId);
  if (!p) return s;
  p.surrendered = true;
  addLog(s, `${p.name} сдаётся. Партия завершена — подсчитываем очки остальных игроков.`, p.color);
  finalizeWinners(s, 'surrender');
  return s;
}

export function buildHistoryRecord(state: GameState): MatchHistoryRecord {
  const scores = state.players.map((p) => {
    const sc = computePlayerScore(p);
    return {
      name: p.name,
      color: p.color,
      score: sc.score,
      uniqueArtifacts: sc.uniqueArtifacts,
    };
  });
  const winner = state.players.find((p) => state.winnerIds.includes(p.id)) ?? state.players[0];
  const winnerScore = computePlayerScore(winner).score;
  return {
    id: state.id,
    dateIso: new Date().toISOString(),
    playerCount: state.players.length,
    winnerName: winner.name,
    winnerColor: winner.color,
    winnerScore,
    surrendered: state.endReason === 'surrender',
    mutualEnd: state.endReason === 'mutual',
    scores,
  };
}

export function getBoardStats(state: GameState): { revealed: number; total: number; dragonHp: number; artifactsLeft: number } {
  let revealed = 0;
  let artifactsLeft = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (state.grid[r][c].revealed) revealed++;
      artifactsLeft += state.grid[r][c].artifacts.filter((a) => !a.consumed && !a.activatedByPlayerId).length;
    }
  }
  for (const u of state.units) {
    if (u.alive) artifactsLeft += u.items.filter((a) => !a.consumed && !a.activatedByPlayerId).length;
  }
  return {
    revealed,
    total: BOARD_SIZE * BOARD_SIZE,
    dragonHp: state.dragon.alive ? state.dragon.hp : 0,
    artifactsLeft,
  };
}


/** Нужно ли закончить ход автоматически: скорость потрачена и больше нечего делать. */
export function shouldAutoEndTurn(state: GameState): boolean {
  if (state.phase !== 'PLAYING' || state.pendingChoice) return false;
  if (!state.turn.hasActed || state.turn.movesRemaining > 0) return false;
  const unit = getUnit(state, state.turn.lockedUnitId ?? state.turn.selectedUnitId);
  if (!unit) return false;
  if (!unit.alive) return true;
  const acting = getCurrentPlayer(state);
  if (unit.petrifiedTurns > 0 || unit.wineSkip > 0) return true;
  if (unit.kind === 'wizard' && !state.turn.attackUsed && getWizardRangedTargets(state, unit).length > 0) return false;
  if (state.turn.pendingExtraTurnUnitId) return true;

  const canActivateNow = !acting.crystalActive && !acting.activatedArtifactThisTurn && !state.turn.crownReturn;
  for (const it of unit.items) {
    if (it.consumed) continue;
    if (canActivateNow && ARTIFACT_CATALOG[it.type].canActivate && !it.activatedByPlayerId) return false;
    if (it.activatedReady && it.activatedByUnitId === unit.id && !state.turn.crownReturn) return false;
  }
  if (isInsideBoard(unit.pos)) {
    const cell = state.grid[unit.pos.r][unit.pos.c];
    if (cell.artifacts.length > 0 && unit.items.length < getCarryLimit(unit)) return false;
    if (cell.revealed) {
      if (cell.type === 'door' && unit.doorTurnsLeft === 0 && (!unit.doorKeyPos || !isSamePos(unit.doorKeyPos, unit.pos))) return false;
      if (cell.type === 'goblin' && !state.goblinNeutral.hiredByPlayerId) return false;
      if (cell.type === 'devil' && !cell.devilUsed && unit.kind !== 'goblin' && unit.kind !== 'rat') return false;
    }
    if (state.horse.discovered && !unit.ridingHorse && isSamePos(unit.pos, state.horse.pos)) return false;
    if (state.horse.cartDiscovered && !state.horse.hasCart && state.horse.cartPos && isSamePos(unit.pos, state.horse.cartPos)) return false;
  }
  return true;
}
