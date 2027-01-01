import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dices,
  Undo2,
  Menu,
  BookOpen,
  ScrollText,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Skull,
  KeyRound,
  UserPlus,
  Flame,
  Hand,
  ArrowDownToLine,
  Zap,
  Sparkles,
  Check,
  X,
  Eye,
  Swords,
} from 'lucide-react';
import { ArtifactIcon, AssetImg, DiceSvg } from './components/AssetImg';
import { BoardView } from './components/BoardView';
import {
  CardInspectorModal,
  ChoiceModal,
  DiceToast,
  GameOverModal,
  InspectorSubject,
  MenuDocsModal,
} from './components/Modals';
import { StartScreen } from './components/StartScreen';
import { playSound } from './game/audio';
import { ARTIFACT_CATALOG, CELL_CATALOG, getTokenImage, ROLE_META, TEAM_META } from './game/catalog';
import { rollD6 } from './game/crypto';
import {
  buildHistoryRecord,
  computePlayerScore,
  createNewGame,
  endGameByAgreement,
  endTurn,
  finishDragonTurn,
  shouldAutoEndTurn,
  getBoardStats,
  getControlledPlayerId,
  getCurrentPlayer,
  getDragonAttackTargets,
  getHeroSpeed,
  getPlayer,
  getSameCellMeleeTargets,
  getUnit,
  getWizardRangedTargets,
  isInsideBoard,
  isSamePos,
  openHireGoblinDialog,
  performActivateArtifact,
  performAttachCart,
  performDragonAttack,
  performDragonMove,
  performDropArtifact,
  performMeleeAttackInPlace,
  performMove,
  performPickupArtifact,
  performSellSoul,
  performToggleMountHorse,
  performUseArtifact,
  performWizardAttack,
  resolvePendingChoice,
  rollDoorUnlock,
  selectUnit,
  surrenderPlayer,
  triggerPoisonDamage,
  undoLastTurn,
} from './game/engine';
import {
  loadActiveGame,
  loadGamesCount,
  loadHistory,
  loadSettings,
  saveActiveGame,
  saveGamesCount,
  saveHistory,
  saveSettings,
  applySettingsToDocument,
} from './game/storage';
import {
  CellState,
  GameSettings,
  GameState,
  MatchHistoryRecord,
  PlayerSetupConfig,
  Pos,
  UnitState,
} from './game/types';

export default function App() {
  const [screen, setScreen] = useState<'START' | 'GAME'>(() => {
    const saved = loadActiveGame();
    return saved && saved.phase !== 'GAME_OVER' ? 'GAME' : 'START';
  });
  const [game, setGame] = useState<GameState | null>(() => loadActiveGame());
  const [history, setHistory] = useState<MatchHistoryRecord[]>(() => loadHistory());
  const [gamesCount, setGamesCount] = useState<number>(() => loadGamesCount());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  const [inspector, setInspector] = useState<InspectorSubject | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTab, setMenuTab] = useState<'rules' | 'game' | undefined>(undefined);
  const [logOpen, setLogOpen] = useState(false);
  const [diceValue, setDiceValue] = useState<number | null>(null);
  const [diceRolling, setDiceRolling] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<'surrender' | 'agree' | null>(null);
  const [agreeChecked, setAgreeChecked] = useState<Record<string, boolean>>({});
  const [hideTokens, setHideTokens] = useState(false);
  const [lastCellPos, setLastCellPos] = useState<Pos | null>(null);
  const lastFxIdRef = useRef<string | null>(null);
  const countedGameIdRef = useRef<string | null>(null);
  const latestGameRef = useRef<GameState | null>(game);
  latestGameRef.current = game;
  const saveTimerRef = useRef<number | null>(null);

  // Persist game state safely (debounced so rapid taps never stutter on Android WebView)
  useEffect(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      saveActiveGame(game);
    }, 250);

    if (game && game.phase === 'GAME_OVER' && countedGameIdRef.current !== game.id) {
      countedGameIdRef.current = game.id;
      saveActiveGame(game);
      const rec = buildHistoryRecord(game);
      const nextHistory = [rec, ...history].slice(0, 40);
      const nextCount = gamesCount + 1;
      setHistory(nextHistory);
      setGamesCount(nextCount);
      saveHistory(nextHistory);
      saveGamesCount(nextCount);
      playSound('victory', settings.soundEnabled);
    }
  }, [game]);

  // Flush pending save immediately when app backgrounds or closes
  useEffect(() => {
    const flush = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      saveActiveGame(latestGameRef.current);
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, []);

  // Persist settings
  useEffect(() => {
    saveSettings(settings);
    applySettingsToDocument(settings);
  }, [settings]);

  // Trigger audio feedback on fx changes
  useEffect(() => {
    if (!game?.lastFx) return;
    if (lastFxIdRef.current === game.lastFx.id) return;
    lastFxIdRef.current = game.lastFx.id;
    const k = game.lastFx.kind;
    if (k === 'flip') playSound('flip', settings.soundEnabled);
    else if (k === 'hit') playSound('hit', settings.soundEnabled);
    else if (k === 'magic') playSound('magic', settings.soundEnabled);
    else if (k === 'portal') playSound('portal', settings.soundEnabled);
    else if (k === 'slide') playSound('slide', settings.soundEnabled);
    else if (k === 'pickup') playSound('pickup', settings.soundEnabled);
    else if (k === 'death') playSound('death', settings.soundEnabled);
    else if (k === 'dice') playSound('dice', settings.soundEnabled);
  }, [game?.lastFx?.id, settings.soundEnabled]);

  const handleStartNew = (configs: PlayerSetupConfig[], opts?: { diagonalBeta?: boolean }) => {
    const fresh = createNewGame(configs, opts);
    countedGameIdRef.current = null;
    setGame(fresh);
    setScreen('GAME');
    playSound('tap', settings.soundEnabled);
  };

  const handleResume = () => {
    if (game && game.phase !== 'GAME_OVER') {
      setScreen('GAME');
      playSound('tap', settings.soundEnabled);
    }
  };

  const handleRollDice = () => {
    playSound('dice', settings.soundEnabled);
    setDiceRolling(true);
    const val = rollD6();
    setDiceValue(val);
    window.setTimeout(() => setDiceRolling(false), 420);
  };

  const updateGame = (next: GameState) => {
    setGame(next);
  };

  // Автоматическое завершение хода: скорость потрачена и других действий не осталось
  useEffect(() => {
    if (!game || !shouldAutoEndTurn(game)) return;
    const id = window.setTimeout(() => {
      setGame((cur) => (cur && shouldAutoEndTurn(cur) ? endTurn(cur) : cur));
    }, 900);
    return () => window.clearTimeout(id);
  }, [game]);

  // Ref-backed stable handlers so React.memo(BoardView) skips all 169-cell re-renders on UI toggles
  const boardHandlersRef = useRef<{
    onCellTap: (pos: Pos) => void;
    onUnitTap: (unit: UnitState) => void;
    onDragonTap: () => void;
    onLongPressCell: (cell: CellState) => void;
    onLongPressBase: (pid: string) => void;
    onLongPressUnit: (u: UnitState) => void;
  }>({
    onCellTap: () => {},
    onUnitTap: () => {},
    onDragonTap: () => {},
    onLongPressCell: () => {},
    onLongPressBase: () => {},
    onLongPressUnit: () => {},
  });

  const stableToggleHideTokens = useCallback(() => setHideTokens((v) => !v), []);
  const stableCellTap = useCallback((pos: Pos) => boardHandlersRef.current.onCellTap(pos), []);
  const stableUnitTap = useCallback((u: UnitState) => boardHandlersRef.current.onUnitTap(u), []);
  const stableDragonTap = useCallback(() => boardHandlersRef.current.onDragonTap(), []);
  const stableLongPressCell = useCallback((c: CellState) => boardHandlersRef.current.onLongPressCell(c), []);
  const stableLongPressBase = useCallback((pid: string) => boardHandlersRef.current.onLongPressBase(pid), []);
  const stableLongPressUnit = useCallback((u: UnitState) => boardHandlersRef.current.onLongPressUnit(u), []);

  if (screen === 'START' || !game) {
    return (
      <>
        <StartScreen
          hasSavedGame={Boolean(game && game.phase !== 'GAME_OVER')}
          gamesCount={gamesCount}
          history={history}
          onStartNew={handleStartNew}
          onResume={handleResume}
          onOpenDocs={() => {
            setMenuTab(undefined);
            setMenuOpen(true);
          }}
        />
        <MenuDocsModal
          open={menuOpen}
          inGame={false}
          settings={settings}
          onChangeSettings={setSettings}
          onClose={() => setMenuOpen(false)}
        />
      </>
    );
  }

  const actingPlayer = getCurrentPlayer(game);
  const controlledOwnerId = getControlledPlayerId(game);
  const controlledOwner = getPlayer(game, controlledOwnerId) ?? actingPlayer;
  const selectedUnit = getUnit(game, game.turn.selectedUnitId);
  const stats = getBoardStats(game);
  const dragonController =
    game.phase === 'DRAGON_TURN' ? getPlayer(game, game.turn.dragonControllerPlayerId) : null;

  // Handle cell taps across PLAYING, DRAGON_TURN, and pendingChoice
  const handleCellTap = (pos: Pos) => {
    if (game.pendingChoice) {
      const ch = game.pendingChoice;
      if (
        ch.kind === 'boulder' ||
        ch.kind === 'sign' ||
        ch.kind === 'portal' ||
        ch.kind === 'control_swap' ||
        ch.kind === 'map_reveal' ||
        ch.kind === 'book_teleport' ||
        ch.kind === 'save_place' ||
        ch.kind === 'tapok_trolls' ||
        (ch.kind === 'crown_move_select' && ch.selectedTargetUnitId)
      ) {
        updateGame(resolvePendingChoice(game, { pos }));
      }
      return;
    }

    if (game.phase === 'DRAGON_TURN') {
      updateGame(performDragonMove(game, pos));
      return;
    }

    if (!selectedUnit) return;

    // Check if Wizard ranged attack hits monster or dragon here
    if (selectedUnit.kind === 'wizard' && !game.turn.hasActed) {
      const wTargets = getWizardRangedTargets(game, selectedUnit);
      const hitTarget = wTargets.find((t) => isSamePos(t.pos, pos));
      if (hitTarget) {
        updateGame(performWizardAttack(game, selectedUnit.id, hitTarget.id, hitTarget.kind));
        return;
      }
    }

    // Check if Warrior/Rogue can attack monster/dragon/enemy standing on the same cell
    if (
      (selectedUnit.kind === 'warrior' || selectedUnit.kind === 'rogue') &&
      isSamePos(selectedUnit.pos, pos)
    ) {
      const sTargets = getSameCellMeleeTargets(game, selectedUnit);
      const preferred =
        sTargets.find((t) => t.kind === 'monster') ??
        sTargets.find((t) => t.kind === 'dragon') ??
        sTargets[0];
      if (preferred) {
        updateGame(performMeleeAttackInPlace(game, selectedUnit.id, preferred.id, preferred.kind));
        return;
      }
    }

    // Attempt normal step move (or trial step advance)
    const next = performMove(game, selectedUnit.id, pos);
    if (next !== game) {
      playSound('step', settings.soundEnabled);
      const movedUnit = getUnit(next, selectedUnit.id);
      if (movedUnit && isInsideBoard(movedUnit.pos)) {
        setLastCellPos({ ...movedUnit.pos });
      } else if (isInsideBoard(pos)) {
        setLastCellPos({ ...pos });
      }
      updateGame(next);
    }
  };

  const handleUnitTap = (unit: UnitState) => {
    if (game.pendingChoice) {
      const ch = game.pendingChoice;
      if (
        ch.kind === 'medusa_target' ||
        ch.kind === 'poison_target' ||
        ch.kind === 'chest_target' ||
        (ch.kind === 'crown_move_select' && !ch.selectedTargetUnitId)
      ) {
        updateGame(resolvePendingChoice(game, { unitId: unit.id }));
      }
      return;
    }

    if (game.phase === 'DRAGON_TURN') {
      const dTargets = getDragonAttackTargets(game);
      if (dTargets.some((t) => t.id === unit.id)) {
        updateGame(performDragonAttack(game, unit.id));
      }
      return;
    }

    // If selected Wizard can ranged attack this unit
    if (selectedUnit && selectedUnit.kind === 'wizard' && unit.playerId !== selectedUnit.playerId) {
      const wTargets = getWizardRangedTargets(game, selectedUnit);
      const hit = wTargets.find((t) => t.kind === 'unit' && t.id === unit.id);
      if (hit) {
        updateGame(performWizardAttack(game, selectedUnit.id, unit.id, 'unit'));
        return;
      }
    }

    // If selected Warrior/Rogue can attack enemy standing on the same cell without moving
    if (
      selectedUnit &&
      (selectedUnit.kind === 'warrior' || selectedUnit.kind === 'rogue') &&
      selectedUnit.id !== unit.id &&
      unit.playerId !== selectedUnit.playerId &&
      isSamePos(unit.pos, selectedUnit.pos)
    ) {
      const sTargets = getSameCellMeleeTargets(game, selectedUnit);
      const hit = sTargets.find((t) => t.kind === 'unit' && t.id === unit.id);
      if (hit) {
        updateGame(performMeleeAttackInPlace(game, selectedUnit.id, unit.id, 'unit'));
        return;
      }
    }

    // If selected melee unit can step into enemy cell to attack
    if (selectedUnit && selectedUnit.id !== unit.id && unit.playerId !== selectedUnit.playerId) {
      const next = performMove(game, selectedUnit.id, unit.pos);
      if (next !== game) {
        updateGame(next);
        return;
      }
    }

    // Otherwise select own unit (or advance trial step if tapping already-selected hero on trial)
    if (unit.playerId === controlledOwnerId) {
      if (selectedUnit && selectedUnit.id === unit.id && isInsideBoard(unit.pos)) {
        const curCell = game.grid[unit.pos.r][unit.pos.c];
        const trialMax = CELL_CATALOG[curCell.type].trialSteps ?? 0;
        if (curCell.revealed && trialMax > 0 && unit.trialProgress > 0 && unit.trialProgress < trialMax) {
          const next = performMove(game, unit.id, unit.pos);
          if (next !== game) {
            playSound('step', settings.soundEnabled);
            updateGame(next);
            return;
          }
        }
      }
      playSound('tap', settings.soundEnabled);
      if (isInsideBoard(unit.pos)) {
        setLastCellPos({ ...unit.pos });
      }
      updateGame(selectUnit(game, unit.id));
    } else if (selectedUnit && isSamePos(unit.pos, selectedUnit.pos)) {
      updateGame(performMove(game, selectedUnit.id, unit.pos));
    }
  };

  const handleDragonTap = () => {
    if (game.phase !== 'PLAYING' || !selectedUnit) return;
    if (selectedUnit.kind === 'wizard') {
      const wTargets = getWizardRangedTargets(game, selectedUnit);
      if (wTargets.some((t) => t.kind === 'dragon')) {
        updateGame(performWizardAttack(game, selectedUnit.id, 'dragon', 'dragon'));
      }
      return;
    }
    if (selectedUnit.kind === 'warrior' || selectedUnit.kind === 'rogue') {
      const sTargets = getSameCellMeleeTargets(game, selectedUnit);
      if (sTargets.some((t) => t.kind === 'dragon')) {
        updateGame(performMeleeAttackInPlace(game, selectedUnit.id, 'dragon', 'dragon'));
        return;
      }
    }
    if (selectedUnit.kind !== 'rat') {
      updateGame(performMove(game, selectedUnit.id, game.dragon.pos));
    }
  };

  boardHandlersRef.current = {
    onCellTap: handleCellTap,
    onUnitTap: handleUnitTap,
    onDragonTap: handleDragonTap,
    onLongPressCell: (cell) => {
      setLastCellPos({ r: cell.r, c: cell.c });
      setInspector({ kind: 'cell', cell });
    },
    onLongPressBase: (pid) => {
      const pl = getPlayer(game, pid);
      if (pl) setInspector({ kind: 'base', owner: pl });
    },
    onLongPressUnit: (u) => {
      const pl = getPlayer(game, u.playerId);
      if (pl) setInspector({ kind: 'unit', unit: u, owner: pl });
    },
  };

  // Context actions for selected unit
  const selCell: CellState | null =
    selectedUnit && isInsideBoard(selectedUnit.pos) ? game.grid[selectedUnit.pos.r][selectedUnit.pos.c] : null;
  const sideInfoCell: CellState | null =
    selCell ?? (lastCellPos && isInsideBoard(lastCellPos) ? game.grid[lastCellPos.r][lastCellPos.c] : null);
  const canPickup = Boolean(selCell && selCell.artifacts.length > 0 && selectedUnit);
  const canDoorRoll = Boolean(
    selCell && selCell.revealed && selCell.type === 'door' && selectedUnit && selectedUnit.doorTurnsLeft === 0 && (!selectedUnit.doorKeyPos || !isSamePos(selectedUnit.doorKeyPos, selectedUnit.pos))
  );
  const canHireGoblin = Boolean(
    selCell && selCell.revealed && selCell.type === 'goblin' && !game.goblinNeutral.hiredByPlayerId && selectedUnit
  );
  const canSellSoul = Boolean(
    selCell && selCell.revealed && selCell.type === 'devil' && !selCell.devilUsed && !actingPlayer.crystalActive && selectedUnit && selectedUnit.kind !== 'goblin' && selectedUnit.kind !== 'rat'
  );
  const canToggleHorse = Boolean(
    selectedUnit &&
      game.horse.discovered &&
      (selectedUnit.ridingHorse || isSamePos(selectedUnit.pos, game.horse.pos))
  );
  const canAttachCart = Boolean(
    selectedUnit &&
      selectedUnit.ridingHorse &&
      game.horse.cartDiscovered &&
      !game.horse.hasCart &&
      game.horse.cartPos &&
      isSamePos(selectedUnit.pos, game.horse.cartPos)
  );
  const sameCellTargets =
    game.phase === 'PLAYING' && !game.pendingChoice && selectedUnit
      ? getSameCellMeleeTargets(game, selectedUnit)
      : [];
  const poisonedByMe = game.units.filter((u) => u.alive && u.poisonedByPlayerId === actingPlayer.id);

  const openAgreeDialog = () => {
    const init: Record<string, boolean> = {};
    for (const p of game.players) init[p.id] = p.surrendered;
    setAgreeChecked(init);
    setMenuOpen(false);
    setConfirmDialog('agree');
  };

  const allAgreed = game.players.every((p) => agreeChecked[p.id]);

  // Split players across left / right side panels cleanly
  const leftPlayers = game.players.filter((_, i) => i % 2 === 0);
  const rightPlayers = game.players.filter((_, i) => i % 2 === 1);

  return (
    <div className="sketch-paper h-full w-full flex flex-col overflow-hidden relative">
      {/* Slim Top Status Bar */}
      <header className="shrink-0 h-12 px-3 flex items-center justify-between gap-2 border-b-[1.5px] border-[#2d2219] bg-[#e3cfa8] z-30">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-3.5 h-3.5 rounded-full border border-[#221d17] shrink-0"
            style={{ backgroundColor: TEAM_META[(dragonController ?? actingPlayer).color].hex }}
          />
          {game.phase === 'DRAGON_TURN' && dragonController ? (
            <span className="font-bold text-sm text-[#922a20] truncate flex items-center gap-1.5">
              <Flame className="w-4 h-4 shrink-0" />
              Ход дракона: {dragonController.name}
            </span>
          ) : (
            <span className="font-bold text-sm text-[#221d17] truncate">
              Ход {game.turnNumber}: {actingPlayer.name}
              {actingPlayer.crystalActive && controlledOwner.id !== actingPlayer.id && (
                <span className="text-[#6b21a8] font-semibold">
                  {' '}(за {controlledOwner.name}
                  {game.turn.crystalResume ? ` · кристалл ${((game.turn.crystalQueue?.length ?? 0) + 1)}` : ''})
                </span>
              )}
              {game.turn.crownReturn && !game.turn.crystalResume && selectedUnit && (
                <span className="text-[#92400e] font-semibold"> · Корона ({selectedUnit.name})</span>
              )}
              {game.turn.isRatTurn && <span className="text-[#5c5143] font-medium"> · Крыса</span>}
              {game.turn.isBonusTurn && <span className="text-[#2e7d47] font-medium"> · Доп. ход</span>}
            </span>
          )}
        </div>

        <div className="hidden md:flex items-center gap-3 text-xs text-[#3b3228] tabular-nums shrink-0">
          <span>Открыто: <strong>{stats.revealed}/{stats.total}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Дракон: <strong>{game.dragon.alive ? `${stats.dragonHp}/4 ХП` : 'повержен'}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Артефакты: <strong>{stats.artifactsLeft}</strong></span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleRollDice}
            className="sketch-btn rounded-lg px-2.5 h-9 flex items-center gap-1.5 text-xs font-semibold"
            aria-label="Бросить кубик"
          >
            <Dices className="w-4 h-4" />
            <span className="hidden sm:inline">1к6</span>
          </button>
          <button
            onClick={() => updateGame(undoLastTurn(game))}
            disabled={game.undoStack.length === 0}
            className="sketch-btn rounded-lg px-2.5 h-9 flex items-center gap-1 text-xs font-semibold tabular-nums"
            aria-label="Отменить ход"
          >
            <Undo2 className="w-4 h-4" />
            <span className="hidden sm:inline">Отмена ({game.undoStack.length})</span>
          </button>
          <button
            onClick={() => {
              setMenuTab('rules');
              setMenuOpen(true);
            }}
            className="sketch-btn rounded-lg px-2.5 h-9 flex items-center gap-1 text-xs font-semibold"
            aria-label="Правила"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Правила</span>
          </button>
          <button
            onClick={() => {
              setMenuTab(undefined);
              setMenuOpen(true);
            }}
            className="sketch-btn rounded-lg px-2.5 h-9 flex items-center gap-1 text-xs font-semibold"
            aria-label="Меню"
          >
            <Menu className="w-4 h-4" />
            <span className="hidden sm:inline">Меню</span>
          </button>
        </div>
      </header>

      {/* Main Landscape Tabletop Area */}
      <div className="flex-1 min-h-0 flex items-stretch overflow-hidden relative">
        {/* Left Player Panels */}
        <aside className="hidden lg:flex flex-col gap-2.5 w-[215px] shrink-0 p-2.5 border-r border-[#2d2219]/30 bg-[#efe2c6] overflow-y-auto paper-scroll">
          {leftPlayers.map((p) => (
            <PlayerPanel
              key={p.id}
              state={game}
              player={p}
              isActive={game.phase === 'PLAYING' && actingPlayer.id === p.id}
              selectedUnitId={selectedUnit?.id ?? null}
              onSelectUnit={(u) => {
                if (isInsideBoard(u.pos)) setLastCellPos({ ...u.pos });
                updateGame(selectUnit(game, u.id));
              }}
              onInspectArtifact={(a) => setInspector({ kind: 'artifact', artifact: a })}
              onInspectUnit={(u) => setInspector({ kind: 'unit', unit: u, owner: p })}
            />
          ))}
        </aside>

        {/* Center Board */}
        <main className="flex-1 min-w-0 min-h-0 relative bg-[#d9c398]/70">
          <BoardView
            state={game}
            animationsEnabled={settings.animationsEnabled}
            hideTokens={hideTokens}
            onToggleHideTokens={stableToggleHideTokens}
            onCellTap={stableCellTap}
            onUnitTap={stableUnitTap}
            onDragonTap={stableDragonTap}
            onLongPressCell={stableLongPressCell}
            onLongPressBase={stableLongPressBase}
            onLongPressUnit={stableLongPressUnit}
          />

          {/* Compact pending-choice guidance banner */}
          {game.pendingChoice &&
            game.pendingChoice.kind !== 'pickup_item' &&
            game.pendingChoice.kind !== 'goblin_hire' &&
            game.pendingChoice.kind !== 'crown_mode' &&
            game.pendingChoice.kind !== 'crown_enemy_artifact' && (
              <div className="absolute top-2 left-2 z-40 sketch-card rounded-lg px-2.5 py-1.5 flex items-center gap-2 max-w-[230px] opacity-90 text-[11px]">
                <div className="text-xs leading-snug">
                  <div className="font-bold text-[#221d17]">{game.pendingChoice.title}</div>
                  <div className="text-[#5c5143]">{game.pendingChoice.description}</div>
                </div>
                {(game.pendingChoice.kind === 'portal' ||
                  game.pendingChoice.kind === 'tapok_trolls' ||
                  game.pendingChoice.kind === 'medusa_target' ||
                  game.pendingChoice.kind === 'poison_target' ||
                  game.pendingChoice.kind === 'chest_target' ||
                  game.pendingChoice.kind === 'crown_move_select') && (
                  <button
                    onClick={() => updateGame(resolvePendingChoice(game, { cancel: true }))}
                    className="sketch-btn rounded-lg px-2.5 py-1.5 text-xs font-semibold shrink-0"
                  >
                    {game.pendingChoice.kind === 'portal' ? 'Остаться' : 'Отмена'}
                  </button>
                )}
              </div>
            )}

          {/* Crystal Room Immediate Swap Round Banner */}
          {game.phase === 'PLAYING' &&
            !game.pendingChoice &&
            game.turn.crystalResume &&
            (() => {
              const turnsLeft = (game.turn.crystalQueue?.length ?? 0) + 1;
              const nextEntry = game.turn.crystalQueue?.[0];
              const nextActorName = nextEntry ? getPlayer(game, nextEntry.actorPlayerId)?.name : null;
              const nextTargetName = nextEntry ? getPlayer(game, nextEntry.targetOwnerId)?.name : null;
              const resumeUnit = getUnit(game, game.turn.crystalResume.triggerUnitId);
              const hasResumeSteps = Boolean(
                game.turn.crystalResume.movesRemaining > 0 && resumeUnit && resumeUnit.alive
              );
              return (
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-40 sketch-card rounded-xl px-4 py-2 flex items-center gap-2.5 max-w-[92%] border-[2px] border-[#6b21a8] bg-[#f6edff]">
                  <Sparkles className="w-4 h-4 text-[#6b21a8] shrink-0" />
                  <div className="text-xs leading-snug">
                    <div className="font-bold text-[#581c87]">
                      Кристальная комната · осталось ходов: {turnsLeft}
                    </div>
                    <div className="text-[#3b2154]">
                      <strong>{actingPlayer.name}</strong> ходит за <strong>{controlledOwner.name}</strong> · без активации артефактов.
                      {nextActorName && nextTargetName && (
                        <span>
                          {' '}Далее: <strong>{nextActorName}</strong> за <strong>{nextTargetName}</strong>.
                        </span>
                      )}
                      {hasResumeSteps && resumeUnit && (
                        <span>
                          {' '}После раунда движение продолжит: <strong>{resumeUnit.name}</strong> (осталось шагов: {game.turn.crystalResume.movesRemaining}).
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* Crown of Mind Control Full-Turn Banner */}
          {game.phase === 'PLAYING' &&
            !game.pendingChoice &&
            !game.turn.crystalResume &&
            game.turn.crownReturn &&
            (() => {
              const controlled = getUnit(game, game.turn.crownReturn.controlledUnitId);
              const controlledOwnerName = controlled ? getPlayer(game, controlled.playerId)?.name : null;
              return (
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-40 sketch-card rounded-xl px-4 py-2 flex items-center gap-3 max-w-[92%] border-[2px] border-[#b45309] bg-[#fff7e6]">
                  <Sparkles className="w-4 h-4 text-[#b45309] shrink-0" />
                  <div className="text-xs leading-snug">
                    <div className="font-bold text-[#92400e]">
                      Корона разума · полный контроль
                    </div>
                    <div className="text-[#5c360c]">
                      Вы управляете <strong>{controlled?.name ?? 'героем'}</strong>
                      {controlledOwnerName ? ` (${controlledOwnerName})` : ''} · осталось шагов: <strong>{game.turn.movesRemaining}</strong>.
                    </div>
                  </div>
                  <button
                    onClick={() => updateGame(endTurn(game))}
                    className="sketch-btn rounded-lg px-2.5 py-1.5 text-xs font-semibold shrink-0"
                  >
                    Вернуть управление
                  </button>
                </div>
              );
            })()}

          {/* Dragon Turn Banner */}
          {game.phase === 'DRAGON_TURN' && (
            <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-40 sketch-card rounded-xl px-4 py-2 flex items-center gap-3 max-w-[92%] border-[#922a20]">
              <div className="text-xs leading-snug">
                <div className="font-bold text-[#922a20]">Ход дракона ({dragonController?.name})</div>
                <div className="text-[#3b3228]">
                  Можно <strong>сходить и атаковать</strong> в один ход ·{' '}
                  Шаг: <strong>{game.turn.dragonMoveDone ? 'сделан' : 'доступен'}</strong> ·{' '}
                  Атака: <strong>{game.turn.dragonAttackDone ? 'сделана' : 'доступна'}</strong>.
                </div>
              </div>
              <button
                onClick={() => updateGame(finishDragonTurn(game))}
                className="sketch-btn rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0"
              >
                {game.turn.dragonMoveDone || game.turn.dragonAttackDone ? 'Завершить' : 'Пропустить'}
              </button>
            </div>
          )}

          {/* Collapsible Event Log Overlay */}
          <div className="absolute bottom-2 left-2 z-30 max-w-[300px] w-[calc(100%-16px)] sm:w-auto">
            <button
              onClick={() => setLogOpen((v) => !v)}
              className="sketch-btn rounded-lg px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5"
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span className="truncate max-w-[200px]">
                {logOpen ? 'Скрыть журнал' : game.log[0]?.text || 'Журнал событий'}
              </span>
              {logOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
            {logOpen && (
              <div className="mt-1.5 sketch-card rounded-xl p-2.5 max-h-48 overflow-y-auto paper-scroll flex flex-col gap-1.5">
                {game.log.slice(0, 20).map((entry) => (
                  <div key={entry.id} className="text-[11px] leading-snug border-b border-[#3b3228]/10 pb-1 last:border-b-0">
                    <span className="text-[#5c5143] tabular-nums mr-1.5">Х{entry.turn}:</span>
                    <span
                      style={{
                        color:
                          entry.color && entry.color !== 'neutral'
                            ? TEAM_META[entry.color].text
                            : '#221d17',
                      }}
                    >
                      {entry.text}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>

        {/* Right Sidebar: Current Cell Info + Right Player Panels */}
        <aside className="hidden md:flex flex-col gap-2.5 w-[225px] shrink-0 p-2.5 border-l border-[#2d2219]/30 bg-[#efe2c6] overflow-y-auto paper-scroll">
          {/* Active / Stepped-On Cell Info Card */}
          <div className="sketch-card rounded-xl p-2.5 flex flex-col gap-2 border-[#2d2219]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#574836]">Клетка под героем</span>
              {sideInfoCell && (
                <button
                  type="button"
                  onClick={() => setInspector({ kind: 'cell', cell: sideInfoCell })}
                  className="text-[11px] font-semibold text-[#1b8a44] hover:underline flex items-center gap-1"
                >
                  <Eye className="w-3 h-3" />
                  Крупно
                </button>
              )}
            </div>

            {sideInfoCell && sideInfoCell.revealed ? (
              <>
                <div className="flex items-center gap-2.5">
                  <div className="w-14 h-14 rounded-md overflow-hidden border-[1.5px] border-[#2d2219] shrink-0 bg-[#211a14]">
                    <div className="w-full h-full" style={{ transform: `rotate(${sideInfoCell.rotation}deg)` }}>
                      <AssetImg src={CELL_CATALOG[sideInfoCell.type].image} alt={CELL_CATALOG[sideInfoCell.type].name} />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-xs font-bold text-[#1e1711] leading-snug">
                      {CELL_CATALOG[sideInfoCell.type].name}
                    </div>
                    <div className="text-[10px] text-[#574836] tabular-nums mt-0.5">
                      {sideInfoCell.isGold ? 'Золотая · ' : ''}{sideInfoCell.rotation}°
                    </div>
                  </div>
                </div>
                <p className="text-[11px] leading-snug text-[#2d2219]">
                  {CELL_CATALOG[sideInfoCell.type].description}
                </p>
                {sideInfoCell.artifacts.length > 0 && (
                  <div className="text-[10px] font-semibold text-[#755300] pt-1 border-t border-[#2d2219]/15">
                    На клетке: {sideInfoCell.artifacts.map((a) => ARTIFACT_CATALOG[a.type].name).join(', ')}
                  </div>
                )}
              </>
            ) : (
              <p className="text-[11px] text-[#574836] leading-snug">
                Выберите героя или шагните на клетку — здесь сразу появится описание того, что она делает.
              </p>
            )}
          </div>

          <div className="hidden lg:flex flex-col gap-2.5">
            {rightPlayers.map((p) => (
              <PlayerPanel
                key={p.id}
                state={game}
                player={p}
                isActive={game.phase === 'PLAYING' && actingPlayer.id === p.id}
                selectedUnitId={selectedUnit?.id ?? null}
                onSelectUnit={(u) => {
                  if (isInsideBoard(u.pos)) setLastCellPos({ ...u.pos });
                  updateGame(selectUnit(game, u.id));
                }}
                onInspectArtifact={(a) => setInspector({ kind: 'artifact', artifact: a })}
                onInspectUnit={(u) => setInspector({ kind: 'unit', unit: u, owner: p })}
              />
            ))}
          </div>
        </aside>
      </div>

      {/* Bottom Action Dock */}
      <footer className="shrink-0 min-h-[58px] px-3 py-2 border-t-[1.5px] border-[#2d2219] bg-[#e3cfa8] flex items-center justify-between gap-2 z-30 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {selectedUnit ? (
            <>
              <button
                onClick={() => setInspector({ kind: 'unit', unit: selectedUnit, owner: getPlayer(game, selectedUnit.playerId) ?? actingPlayer })}
                className="flex items-center gap-2 pr-2 border-r border-[#2d2219]/25 text-left shrink-0"
              >
                <div className="w-9 h-9 rounded-full overflow-hidden border-[1.5px] border-[#1e1711] bg-[#fffaf0]">
                  <AssetImg
                    src={getTokenImage(selectedUnit.kind, getPlayer(game, selectedUnit.playerId)?.color)}
                    alt={selectedUnit.name}
                  />
                </div>
                <div className="leading-tight">
                  <div className="text-xs font-bold text-[#1e1711] whitespace-nowrap">{selectedUnit.name}</div>
                  <div className="text-[11px] text-[#574836] tabular-nums whitespace-nowrap">
                    ХП {selectedUnit.hp}/{selectedUnit.maxHp} · Шаги: {game.turn.movesRemaining}/{getHeroSpeed(game, selectedUnit)}
                  </div>
                </div>
              </button>

              {selCell && (
                <button
                  onClick={() => setInspector({ kind: 'cell', cell: selCell })}
                  className="sketch-btn rounded-lg px-3 min-h-[42px] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Eye className="w-4 h-4" />
                  Посмотреть клетку
                </button>
              )}

              {sameCellTargets.map((tgt) => (
                <button
                  key={`${tgt.kind}:${tgt.id}`}
                  onClick={() => updateGame(performMeleeAttackInPlace(game, selectedUnit.id, tgt.id, tgt.kind))}
                  className="sketch-btn sketch-btn-danger rounded-lg px-3 min-h-[42px] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Swords className="w-4 h-4" />
                  Атаковать: {tgt.label}
                </button>
              ))}

              {canPickup && (
                <button
                  onClick={() => updateGame(performPickupArtifact(game, selectedUnit.id))}
                  className="sketch-btn rounded-lg px-3 min-h-[42px] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Hand className="w-4 h-4" />
                  Взять
                </button>
              )}

              {selectedUnit.items.map((item) => {
                const meta = ARTIFACT_CATALOG[item.type];
                const canAct =
                  meta.canActivate &&
                  !item.activatedByPlayerId &&
                  !actingPlayer.crystalActive &&
                  !actingPlayer.activatedArtifactThisTurn &&
                  !game.turn.crownReturn;
                const canUse =
                  item.activatedReady &&
                  !actingPlayer.crystalActive &&
                  item.activatedByUnitId === selectedUnit.id &&
                  !game.turn.crownReturn;
                return (
                  <div key={item.id} className="flex items-center gap-1 bg-[#fcf9f2] border border-[#3b3228]/40 rounded-lg px-1.5 py-1 shrink-0">
                    <button
                      onClick={() => setInspector({ kind: 'artifact', artifact: item })}
                      className="w-7 h-7 rounded-full overflow-hidden border border-[#c8962e] bg-[#1e1812]"
                      title={meta.name}
                    >
                      <ArtifactIcon type={item.type} />
                    </button>
                    {canAct && (
                      <button
                        onClick={() => updateGame(performActivateArtifact(game, selectedUnit.id, item.id))}
                        className="sketch-btn rounded px-2 h-8 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                        title="Активировать (бесплатно, сработает со следующего хода)"
                      >
                        <Zap className="w-3 h-3" />
                        Актив.
                      </button>
                    )}
                    {canUse && (
                      <button
                        onClick={() => updateGame(performUseArtifact(game, selectedUnit.id, item.id))}
                        className="sketch-btn sketch-btn-primary rounded px-2 h-8 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                        title={`Использовать (осталось ${item.activationTurnsLeft} х.)`}
                      >
                        <Sparkles className="w-3 h-3" />
                        Исп. ({item.activationTurnsLeft})
                      </button>
                    )}
                    <button
                      onClick={() => updateGame(performDropArtifact(game, selectedUnit.id, item.id))}
                      className="sketch-btn rounded px-1.5 h-8 text-[11px]"
                      title="Положить на клетку"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}

              {canDoorRoll && (
                <button
                  onClick={() => updateGame(rollDoorUnlock(game, selectedUnit.id))}
                  className="sketch-btn rounded-lg px-3 min-h-[42px] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4" />
                  1к6 Дверь
                </button>
              )}

              {canHireGoblin && (
                <button
                  onClick={() => updateGame(openHireGoblinDialog(game, selectedUnit.id))}
                  className="sketch-btn rounded-lg px-3 min-h-[42px] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  Нанять гоблина
                </button>
              )}

              {canToggleHorse && (
                <button
                  onClick={() => updateGame(performToggleMountHorse(game, selectedUnit.id))}
                  className="sketch-btn rounded-lg px-3 min-h-[42px] text-xs font-semibold whitespace-nowrap"
                >
                  {selectedUnit.ridingHorse ? 'Слезть с лошади' : 'Сесть на лошадь'}
                </button>
              )}

              {canAttachCart && (
                <button
                  onClick={() => updateGame(performAttachCart(game, selectedUnit.id))}
                  className="sketch-btn rounded-lg px-3 min-h-[42px] text-xs font-semibold whitespace-nowrap"
                >
                  Прицепить телегу
                </button>
              )}

              {canSellSoul && (
                <button
                  onClick={() => updateGame(performSellSoul(game, selectedUnit.id))}
                  className="sketch-btn sketch-btn-danger rounded-lg px-3 min-h-[42px] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Skull className="w-4 h-4" />
                  Продать душу (+3 ПО)
                </button>
              )}
            </>
          ) : (
            <span className="text-xs text-[#5c5143] whitespace-nowrap">
              {game.phase === 'DRAGON_TURN'
                ? 'Управляйте драконом на поле.'
                : `Выберите героя команды «${controlledOwner.name}» для хода.`}
            </span>
          )}

          {/* Remote Poison trigger buttons if owner poisoned any enemy */}
          {poisonedByMe.map((tgt) => (
            <button
              key={tgt.id}
              onClick={() => updateGame(triggerPoisonDamage(game, tgt.id))}
              className="sketch-btn sketch-btn-danger rounded-lg px-2.5 min-h-[42px] text-xs font-semibold whitespace-nowrap"
            >
              Яд: −1 ХП ({tgt.name})
            </button>
          ))}
        </div>

        {/* End Turn button */}
        <button
          onClick={() => {
            playSound('tap', settings.soundEnabled);
            updateGame(endTurn(game));
          }}
          disabled={game.phase !== 'PLAYING' || Boolean(game.pendingChoice)}
          className="sketch-btn sketch-btn-primary rounded-xl px-4 min-h-[44px] text-sm font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          {game.turn.crownReturn && !game.turn.crystalResume ? 'Вернуть управление' : 'Завершить ход'}
          <ChevronRight className="w-4 h-4" />
        </button>
      </footer>

      {/* Modals */}
      <DiceToast value={diceValue} rolling={diceRolling} onClose={() => setDiceValue(null)} />
      <CardInspectorModal subject={inspector} onClose={() => setInspector(null)} />
      <ChoiceModal
        state={game}
        choice={game.pendingChoice}
        onResolve={(payload) => updateGame(resolvePendingChoice(game, payload))}
      />
      <GameOverModal
        state={game}
        onNewGame={() => {
          setScreen('START');
          setGame(null);
        }}
      />
      <MenuDocsModal
        open={menuOpen}
        initialTab={menuTab}
        inGame={true}
        settings={settings}
        onChangeSettings={setSettings}
        onClose={() => setMenuOpen(false)}
        currentPlayerName={actingPlayer.name}
        onAgreeEnd={openAgreeDialog}
        onSurrender={() => {
          setMenuOpen(false);
          setConfirmDialog('surrender');
        }}
        onExitToStart={() => {
          setMenuOpen(false);
          setScreen('START');
        }}
      />

      {/* In-app Confirmation Modals (no window.confirm) */}
      {confirmDialog === 'surrender' && (
        <div className="fixed inset-0 bg-[#221d17]/55 flex items-center justify-center p-4 z-50">
          <div className="sketch-card rounded-2xl max-w-sm w-full p-5 flex flex-col gap-4">
            <h3 className="font-display text-xl font-bold text-[#221d17]">Сдаться?</h3>
            <p className="text-sm text-[#3b3228]">
              Игрок <strong>{actingPlayer.name}</strong> сдаётся. Партия завершится, очки остальных игроков будут подсчитаны.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDialog(null)}
                className="sketch-btn flex-1 min-h-[44px] rounded-xl text-sm font-semibold"
              >
                Отмена
              </button>
              <button
                onClick={() => {
                  setConfirmDialog(null);
                  updateGame(surrenderPlayer(game, actingPlayer.id));
                }}
                className="sketch-btn sketch-btn-danger flex-1 min-h-[44px] rounded-xl text-sm font-bold"
              >
                Да, сдаться
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDialog === 'agree' && (
        <div className="fixed inset-0 bg-[#221d17]/55 flex items-center justify-center p-4 z-50">
          <div className="sketch-card rounded-2xl max-w-sm w-full p-5 flex flex-col gap-3">
            <h3 className="font-display text-xl font-bold text-[#221d17]">Закончить по договору</h3>
            <p className="text-xs text-[#5c5143]">Каждый игрок должен подтвердить завершение партии:</p>
            <div className="flex flex-col gap-2">
              {game.players.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setAgreeChecked((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                  className="sketch-btn rounded-xl p-2.5 flex items-center justify-between min-h-[44px] text-sm font-semibold"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: TEAM_META[p.color].hex }} />
                    {p.name}
                  </span>
                  {agreeChecked[p.id] ? (
                    <Check className="w-4 h-4 text-[#2e7d47]" />
                  ) : (
                    <X className="w-4 h-4 text-[#5c5143]/50" />
                  )}
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setConfirmDialog(null)}
                className="sketch-btn flex-1 min-h-[44px] rounded-xl text-sm font-semibold"
              >
                Отмена
              </button>
              <button
                disabled={!allAgreed}
                onClick={() => {
                  setConfirmDialog(null);
                  updateGame(endGameByAgreement(game));
                }}
                className="sketch-btn sketch-btn-primary flex-1 min-h-[44px] rounded-xl text-sm font-bold"
              >
                Завершить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle hidden reference to DiceSvg to confirm usage */}
      <span className="hidden"><DiceSvg value={1} /></span>
    </div>
  );
}

const PlayerPanel: React.FC<{
  state: GameState;
  player: GameState['players'][number];
  isActive: boolean;
  selectedUnitId: string | null;
  onSelectUnit: (u: UnitState) => void;
  onInspectArtifact: (a: GameState['players'][number]['deliveredArtifacts'][number]) => void;
  onInspectUnit: (u: UnitState) => void;
}> = ({ state, player, isActive, selectedUnitId, onSelectUnit, onInspectArtifact, onInspectUnit }) => {
  const tMeta = TEAM_META[player.color];
  const sc = computePlayerScore(player);
  const myUnits = state.units.filter((u) => u.playerId === player.id && u.alive);

  return (
    <div
      className={`rounded-xl p-2.5 border-[1.5px] flex flex-col gap-2 transition-colors ${
        isActive ? 'shadow-md' : 'opacity-90'
      }`}
      style={{
        backgroundColor: isActive ? tMeta.light : '#fcf9f2',
        borderColor: isActive ? tMeta.border : 'rgba(59, 50, 40, 0.35)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-3 h-3 rounded-full shrink-0 border border-[#221d17]" style={{ backgroundColor: tMeta.hex }} />
          <span className="font-bold text-xs text-[#221d17] truncate">{player.name}</span>
        </div>
        <span className="font-display text-base font-bold tabular-nums text-[#221d17] shrink-0">
          {sc.score} ПО
        </span>
      </div>

      {/* Hero list */}
      <div className="flex flex-col gap-1">
        {myUnits.map((u) => {
          const isSel = u.id === selectedUnitId;
          return (
            <button
              key={u.id}
              onClick={() => onSelectUnit(u)}
              onContextMenu={(e) => {
                e.preventDefault();
                onInspectUnit(u);
              }}
              className={`flex items-center justify-between gap-1.5 p-1 rounded-lg text-left border transition-colors min-h-[38px] ${
                isSel ? 'bg-[#fcf9f2] border-[#f59e0b]' : 'bg-[#f4efe4]/60 border-transparent hover:border-[#3b3228]/30'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-6 h-6 rounded-full overflow-hidden border border-[#221d17] shrink-0 bg-[#fcf9f2]">
                  <AssetImg src={getTokenImage(u.kind, player.color)} alt={u.name} />
                </div>
                <span className="text-[11px] font-medium text-[#221d17] truncate">
                  {ROLE_META[u.kind].name}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {u.items.length > 0 && (
                  <span className="w-4 h-4 rounded-full overflow-hidden border border-[#c8962e] bg-[#1e1812]">
                    <ArtifactIcon type={u.items[0].type} />
                  </span>
                )}
                <span className="text-[10px] font-bold tabular-nums text-[#5c5143]">{u.hp}/{u.maxHp}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Delivered artifacts */}
      {player.deliveredArtifacts.length > 0 && (
        <div className="pt-1 border-t border-[#3b3228]/15 flex flex-wrap gap-1">
          {player.deliveredArtifacts.map((a) => (
            <button
              key={a.id}
              onClick={() => onInspectArtifact(a)}
              className="w-6 h-6 rounded-full overflow-hidden border border-[#c8962e] bg-[#1e1812] relative"
              title={`${ARTIFACT_CATALOG[a.type].name} (+${ARTIFACT_CATALOG[a.type].vp} ПО)`}
            >
              <ArtifactIcon type={a.type} />
            </button>
          ))}
          {player.devilBonusPoints > 0 && (
            <span className="text-[10px] font-bold text-[#922a20] tabular-nums self-center ml-0.5">
              +{player.devilBonusPoints} Дьявол
            </span>
          )}
        </div>
      )}
    </div>
  );
};
