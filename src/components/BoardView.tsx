import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Maximize2, Eye, EyeOff } from 'lucide-react';
import { CELL_CATALOG, getTokenImage, TEAM_META } from '../game/catalog';
import {
  BOARD_SIZE,
  getBaseOwnerAt,
  getDragonAttackTargets,
  getDragonLegalMoves,
  getLegalStepTargets,
  getSameCellMeleeTargets,
  getUnit,
  getWizardRangedTargets,
  isSamePos,
} from '../game/engine';
import { CellState, GameState, Pos, UnitState } from '../game/types';
import { ArtifactIcon, AssetImg } from './AssetImg';

interface BoardViewProps {
  state: GameState;
  animationsEnabled: boolean;
  hideTokens: boolean;
  onToggleHideTokens: () => void;
  onCellTap: (pos: Pos) => void;
  onUnitTap: (unit: UnitState) => void;
  onDragonTap: () => void;
  onLongPressCell: (cell: CellState) => void;
  onLongPressBase: (playerId: string) => void;
  onLongPressUnit: (unit: UnitState) => void;
}

const CELL_PX = 56;
const GAP_PX = 2;
const GRID_SPAN = 13; // r=-1..11, c=-1..11 (11x11 board + 1 cell outer ring for bases)
const BOARD_TOTAL_PX = GRID_SPAN * (CELL_PX + GAP_PX);

// Static precomputed 13x13 slot coordinates (never re-allocated per render)
const BOARD_SLOTS: Pos[] = [];
for (let r = -1; r <= BOARD_SIZE; r++) {
  for (let c = -1; c <= BOARD_SIZE; c++) {
    BOARD_SLOTS.push({ r, c });
  }
}

const posKey = (r: number, c: number) => `${r},${c}`;

export const BoardView: React.FC<BoardViewProps> = React.memo(({
  state,
  animationsEnabled,
  hideTokens,
  onToggleHideTokens,
  onCellTap,
  onUnitTap,
  onDragonTap,
  onLongPressCell,
  onLongPressBase,
  onLongPressUnit,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const boardLayerRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef({ x: 0, y: 0, scale: 0.85 });
  const rafIdRef = useRef<number | null>(null);
  // Keep latest callbacks in ref so pan/pinch handlers stay stable without re-rendering
  const [, forceTick] = useState(0);
  void forceTick;

  // Pan & pinch refs
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
    moved: boolean;
    startDist: number;
    startScale: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
    moved: false,
    startDist: 0,
    startScale: 1,
  });

  const longPressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);

  const applyTransformNow = useCallback(() => {
    const el = boardLayerRef.current;
    if (!el) return;
    const { x, y, scale } = transformRef.current;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  }, []);

  const scheduleTransform = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      applyTransformNow();
    });
  }, [applyTransformNow]);

  const setZoomBy = useCallback(
    (factor: number) => {
      const next = Math.max(0.45, Math.min(2.6, transformRef.current.scale * factor));
      transformRef.current.scale = next;
      scheduleTransform();
    },
    [scheduleTransform]
  );

  const fitBoard = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 20;
    const s = Math.min((rect.width - pad) / BOARD_TOTAL_PX, (rect.height - pad) / BOARD_TOTAL_PX, 1.4);
    transformRef.current = { x: 0, y: 0, scale: Math.max(0.45, Math.min(2.2, s)) };
    applyTransformNow();
  }, [applyTransformNow]);

  useEffect(() => {
    fitBoard();
    window.addEventListener('resize', fitBoard);
    return () => {
      window.removeEventListener('resize', fitBoard);
      if (rafIdRef.current !== null) window.cancelAnimationFrame(rafIdRef.current);
    };
  }, [fitBoard]);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origOffsetX: transformRef.current.x,
        origOffsetY: transformRef.current.y,
        moved: false,
        startDist: 0,
        startScale: transformRef.current.scale,
      };
    } else if (pointersRef.current.size === 2) {
      clearLongPress();
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      gestureRef.current.mode = 'pinch';
      gestureRef.current.startDist = Math.max(10, dist);
      gestureRef.current.startScale = transformRef.current.scale;
      gestureRef.current.moved = true;
    }
  }, [clearLongPress]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (gestureRef.current.mode === 'pan' && pointersRef.current.size === 1) {
      const dx = e.clientX - gestureRef.current.startX;
      const dy = e.clientY - gestureRef.current.startY;
      if (Math.hypot(dx, dy) > 8) {
        gestureRef.current.moved = true;
        clearLongPress();
      }
      if (gestureRef.current.moved) {
        transformRef.current.x = gestureRef.current.origOffsetX + dx;
        transformRef.current.y = gestureRef.current.origOffsetY + dy;
        scheduleTransform();
      }
    } else if (gestureRef.current.mode === 'pinch' && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const next = gestureRef.current.startScale * (dist / gestureRef.current.startDist);
      transformRef.current.scale = Math.max(0.45, Math.min(2.6, next));
      scheduleTransform();
    }
  }, [clearLongPress, scheduleTransform]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      gestureRef.current.mode = 'none';
    }
    clearLongPress();
  }, [clearLongPress]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    setZoomBy(e.deltaY < 0 ? 1.12 : 0.89);
  }, [setZoomBy]);

  const startLongPress = useCallback((cb: () => void) => {
    longPressedRef.current = false;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      cb();
    }, 450);
  }, [clearLongPress]);

  // Precompute O(1) board lookup structures whenever game state updates
  const {
    selectedUnit,
    unitsByKey,
    saveMarkerSet,
    moveSet,
    wizTargetSet,
    dragonMoveSet,
    dragonTargetSet,
    pendingToneMap,
    pendingUnitSet,
    allUnitsPending,
  } = useMemo(() => {
    const sel = getUnit(state, state.turn.selectedUnitId);
    const uMap = new Map<string, UnitState[]>();
    const saves = new Set<string>();
    for (const u of state.units) {
      if (!u.alive) continue;
      const k = posKey(u.pos.r, u.pos.c);
      const arr = uMap.get(k);
      if (arr) arr.push(u);
      else uMap.set(k, [u]);
      if (u.savePos) saves.add(posKey(u.savePos.r, u.savePos.c));
    }

    const moves = new Set<string>();
    const wiz = new Set<string>();
    if (state.phase === 'PLAYING' && !state.pendingChoice && sel) {
      for (const p of getLegalStepTargets(state, sel)) moves.add(posKey(p.r, p.c));
      if (sel.kind === 'wizard') {
        for (const t of getWizardRangedTargets(state, sel)) wiz.add(posKey(t.pos.r, t.pos.c));
      } else if (sel.kind === 'warrior' || sel.kind === 'rogue') {
        for (const t of getSameCellMeleeTargets(state, sel)) wiz.add(posKey(t.pos.r, t.pos.c));
      }
    }

    const dMoves = new Set<string>();
    const dTargets = new Set<string>();
    if (state.phase === 'DRAGON_TURN') {
      for (const p of getDragonLegalMoves(state)) dMoves.add(posKey(p.r, p.c));
      for (const t of getDragonAttackTargets(state)) dTargets.add(t.id);
    }

    const pMap = new Map<string, 'blue' | 'amber' | 'green'>();
    const pUnits = new Set<string>();
    let allPending = false;
    const ch = state.pendingChoice;
    if (ch) {
      if (
        ch.kind === 'boulder' ||
        ch.kind === 'sign' ||
        ch.kind === 'portal' ||
        ch.kind === 'book_teleport' ||
        ch.kind === 'save_place' ||
        ch.kind === 'tapok_trolls'
      ) {
        const tone = ch.kind === 'tapok_trolls' ? 'amber' : 'blue';
        for (const p of ch.options) pMap.set(posKey(p.r, p.c), tone);
      } else if (ch.kind === 'control_swap') {
        for (const p of ch.validPositions) pMap.set(posKey(p.r, p.c), 'blue');
        if (ch.firstPos) pMap.set(posKey(ch.firstPos.r, ch.firstPos.c), 'green');
      } else if (ch.kind === 'map_reveal') {
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            if (!state.grid[r][c].revealed) pMap.set(posKey(r, c), 'green');
          }
        }
      } else if (ch.kind === 'medusa_target' || ch.kind === 'poison_target' || ch.kind === 'chest_target') {
        for (const id of ch.targetUnitIds) pUnits.add(id);
      } else if (ch.kind === 'crown_move_select' && !ch.selectedTargetUnitId) {
        allPending = true;
      }
    }

    return {
      selectedUnit: sel,
      unitsByKey: uMap,
      saveMarkerSet: saves,
      moveSet: moves,
      wizTargetSet: wiz,
      dragonMoveSet: dMoves,
      dragonTargetSet: dTargets,
      pendingToneMap: pMap,
      pendingUnitSet: pUnits,
      allUnitsPending: allPending,
    };
  }, [state]);

  const isUnitDragonTarget = useCallback((unitId: string) => dragonTargetSet.has(unitId), [dragonTargetSet]);
  const isUnitPendingTarget = useCallback(
    (unitId: string) => allUnitsPending || pendingUnitSet.has(unitId),
    [allUnitsPending, pendingUnitSet]
  );

  const fxPosKey =
    animationsEnabled && state.lastFx && state.lastFx.pos
      ? posKey(state.lastFx.pos.r, state.lastFx.pos.c)
      : null;
  const fxKind = animationsEnabled && state.lastFx ? state.lastFx.kind : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden touch-board flex items-center justify-center"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      {/* Transformed 13x13 tabletop surface (updated directly via RAF for 60fps pan/pinch) */}
      <div
        ref={boardLayerRef}
        className="relative shrink-0 board-gpu-layer"
        style={{
          width: `${BOARD_TOTAL_PX}px`,
          height: `${BOARD_TOTAL_PX}px`,
          transform: `translate3d(${transformRef.current.x}px, ${transformRef.current.y}px, 0) scale(${transformRef.current.scale})`,
        }}
      >
        {animationsEnabled && state.lastFx?.from && state.lastFx.style && state.lastFx.pos && (() => {
          const fx = state.lastFx!;
          const STEP = CELL_PX + GAP_PX;
          const cx = (p: Pos) => (p.c + 1) * STEP + CELL_PX / 2;
          const cy = (p: Pos) => (p.r + 1) * STEP + CELL_PX / 2;
          const sx = cx(fx.from!);
          const sy = cy(fx.from!);
          const dx = cx(fx.pos!) - sx;
          const dy = cy(fx.pos!) - sy;
          const len = Math.max(1, Math.hypot(dx, dy));
          const nx = -dy / len;
          const ny = dx / len;
          const N = 10;
          return (
            <div key={fx.id} className="absolute inset-0 pointer-events-none z-[70]">
              {Array.from({ length: N }, (_, i) => {
                const size = 16 + (i % 3) * 7;
                const wob = Math.sin(i * 2.3) * 11;
                return (
                  <div
                    key={i}
                    className={`flame-p proj-${fx.style}`}
                    style={{
                      left: sx - size / 2,
                      top: sy - size / 2,
                      width: size,
                      height: size,
                      animationDelay: `${i * 90}ms`,
                      ['--dx' as string]: `${dx}px`,
                      ['--dy' as string]: `${dy}px`,
                      ['--wx' as string]: `${nx * wob}px`,
                      ['--wy' as string]: `${ny * wob}px`,
                    }}
                  />
                );
              })}
              <div
                className={`flame-burst proj-${fx.style}`}
                style={{ left: sx + dx - 24, top: sy + dy - 24 }}
              />
            </div>
          );
        })()}
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${GRID_SPAN}, ${CELL_PX}px)`,
            gridTemplateRows: `repeat(${GRID_SPAN}, ${CELL_PX}px)`,
            gap: `${GAP_PX}px`,
          }}
        >
          {BOARD_SLOTS.map((pos) => {
            const key = posKey(pos.r, pos.c);
            const inside = pos.r >= 0 && pos.r < BOARD_SIZE && pos.c >= 0 && pos.c < BOARD_SIZE;
            const baseOwner = !inside ? getBaseOwnerAt(state, pos) : null;
            const cell = inside ? state.grid[pos.r][pos.c] : null;

            if (!inside && !baseOwner) {
              return <div key={`${pos.r},${pos.c}`} className="w-full h-full" />;
            }

            const unitsHere = unitsByKey.get(key) ?? EMPTY_UNITS;
            const dragonHere = state.dragon.spawned && state.dragon.alive && isSamePos(state.dragon.pos, pos);
            const horseHere = state.horse.discovered && isSamePos(state.horse.pos, pos) && state.horse.riderIds.length === 0;
            const cartHere = state.horse.cartDiscovered && !state.horse.hasCart && state.horse.cartPos && isSamePos(state.horse.cartPos, pos);
            const isMove = moveSet.has(key);
            const isWizTgt = wizTargetSet.has(key);
            const isDrgMove = dragonMoveSet.has(key);
            const pendTone = pendingToneMap.get(key);
            const isHit = fxPosKey === key && (fxKind === 'hit' || fxKind === 'magic');
            const isFlip = fxPosKey === key && fxKind === 'flip';

            // Base slot rendering
            if (!inside && baseOwner) {
              const tMeta = TEAM_META[baseOwner.color];
              return (
                <div
                  key={`base_${pos.r},${pos.c}`}
                  onPointerDown={() => startLongPress(() => onLongPressBase(baseOwner.id))}
                  onPointerUp={clearLongPress}
                  onPointerLeave={clearLongPress}
                  onClick={() => {
                    if (gestureRef.current.moved || longPressedRef.current) return;
                    onCellTap(pos);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onLongPressBase(baseOwner.id);
                  }}
                  className={`relative rounded-md flex items-center justify-center cursor-pointer transition-transform ${
                    isMove ? 'ring-3 ring-[#16c65f] z-10' : ''
                  }`}
                  style={{
                    backgroundColor: tMeta.light,
                    border: `2px dashed ${tMeta.border}`,
                  }}
                >
                  <span className="text-[9px] font-bold opacity-55 pointer-events-none select-none" style={{ color: tMeta.text }}>
                    БАЗА
                  </span>
                  {!hideTokens && renderUnitsOverlay(unitsHere, selectedUnit?.id ?? null, isUnitDragonTarget, isUnitPendingTarget, (u) => {
                    if (gestureRef.current.moved || longPressedRef.current) return;
                    onUnitTap(u);
                  }, (u) => startLongPress(() => onLongPressUnit(u)), clearLongPress)}
                </div>
              );
            }

            // Inner 11x11 dungeon tile
            const meta = CELL_CATALOG[cell!.type];
            const saveMarkerHere = saveMarkerSet.has(key);

            return (
              <div
                key={cell!.id}
                onPointerDown={() => startLongPress(() => onLongPressCell(cell!))}
                onPointerUp={clearLongPress}
                onPointerLeave={clearLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onLongPressCell(cell!);
                }}
                onClick={() => {
                  if (gestureRef.current.moved || longPressedRef.current) return;
                  if (dragonHere && (isWizTgt || (state.phase === 'PLAYING' && selectedUnit && selectedUnit.kind !== 'wizard' && selectedUnit.kind !== 'rat' && isMove))) {
                    onCellTap(pos);
                    return;
                  }
                  onCellTap(pos);
                }}
                className={`relative rounded-[4px] overflow-visible cursor-pointer select-none ${
                  isHit ? 'anim-shake' : ''
                } ${isFlip ? 'anim-flip' : ''}`}
                style={{
                  border: cell!.isGold ? '2px solid #9a5a00' : '1.5px solid #000',
                  backgroundColor: cell!.revealed ? '#121214' : cell!.isGold ? '#ffb800' : '#000000',
                }}
              >
                {/* Tile face */}
                {cell!.revealed ? (
                  <div
                    className="w-full h-full overflow-hidden rounded-[3px]"
                    style={{
                      transform: `rotate(${cell!.rotation}deg)`,
                    }}
                  >
                    <AssetImg src={meta.image} alt={meta.name} />
                  </div>
                ) : (
                  <div
                    className={`w-full h-full flex items-center justify-center rounded-[3px] p-1.5 ${
                      cell!.isGold ? 'tile-back-gold' : 'tile-back-black'
                    }`}
                  >
                    <div
                      className={`w-full h-full rounded-[2px] flex items-center justify-center ${
                        cell!.isGold ? 'tile-back-gold-inner' : 'tile-back-black-inner'
                      }`}
                    >
                      <div
                        className={`w-3.5 h-3.5 rotate-45 ${
                          cell!.isGold ? 'tile-back-gold-diamond' : 'tile-back-black-diamond'
                        }`}
                      />
                    </div>
                  </div>
                )}

                {/* Highlight overlays */}
                {isMove && (
                  <div className="absolute inset-0 rounded-[4px] ring-[3px] ring-[#16c65f] bg-[#16c65f]/28 pointer-events-none z-20" />
                )}
                {isWizTgt && (
                  <div className="absolute inset-0 rounded-[4px] ring-[3px] ring-[#f59e0b] bg-[#f59e0b]/30 pointer-events-none z-20" />
                )}
                {isDrgMove && (
                  <div className="absolute inset-0 rounded-[4px] ring-[3px] ring-[#ef233c] bg-[#ef233c]/30 pointer-events-none z-20" />
                )}
                {pendTone && (
                  <div
                    className={`absolute inset-0 rounded-[4px] ring-[3px] pointer-events-none z-20 anim-pulse-border ${
                      pendTone === 'amber'
                        ? 'ring-[#f59e0b] bg-[#f59e0b]/32'
                        : pendTone === 'green'
                        ? 'ring-[#16c65f] bg-[#16c65f]/32'
                        : 'ring-[#0ea5e9] bg-[#0ea5e9]/32'
                    }`}
                  />
                )}

                {/* Hit flash */}
                {isHit && (
                  <div className="absolute inset-0 rounded-[4px] bg-[#ff1a1a] pointer-events-none z-[60] anim-hurt" />
                )}

                {/* Miniboss HP badge */}
                {cell!.revealed && cell!.monsterHp !== null && cell!.monsterHp > 0 && (
                  <div className="absolute top-0.5 right-0.5 bg-[#c62828] text-[#fffaf0] text-[9px] font-bold px-1 rounded leading-tight tabular-nums z-20 border border-[#fffaf0]/80">
                    {cell!.monsterHp}/{cell!.monsterMaxHp}
                  </div>
                )}

                {/* Save marker indicator */}
                {saveMarkerHere && (
                  <div className="absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full bg-[#0ea5e9] border border-[#fffaf0] z-20" title="Метка сохранения" />
                )}

                {/* Dropped / revealed artifacts on cell */}
                {cell!.artifacts.length > 0 && (
                  <div className="absolute bottom-0.5 left-0.5 flex items-center z-20 pointer-events-none">
                    <div className="w-5 h-5 rounded-full border border-[#e0a116] bg-[#1e1812] shadow overflow-hidden">
                      <ArtifactIcon type={cell!.artifacts[cell!.artifacts.length - 1].type} />
                    </div>
                    {cell!.artifacts.length > 1 && (
                      <span className="-ml-1.5 bg-[#e0a116] text-[#1e1812] text-[9px] font-bold px-1 rounded-full leading-tight tabular-nums">
                        ×{cell!.artifacts.length}
                      </span>
                    )}
                  </div>
                )}

                {/* Unmounted Ghost Horse token (~0.86x cell size so tile shows clearly) */}
                {!hideTokens && horseHere && (
                  <div
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none"
                    style={{ width: `${Math.round(CELL_PX * 0.86)}px`, height: `${Math.round(CELL_PX * 0.86)}px` }}
                  >
                    <AssetImg src={getTokenImage('horse')} alt="Призрачная лошадь" className="w-full h-full object-contain" />
                  </div>
                )}

                {/* Unattached Cart token */}
                {!hideTokens && cartHere && (
                  <div
                    className="absolute right-0.5 bottom-0.5 z-10 pointer-events-none w-6 h-6"
                  >
                    <AssetImg src={getTokenImage('cart')} alt="Телега" className="w-full h-full object-contain" />
                  </div>
                )}

                {/* Dragon boss token (rendered BELOW hero tokens so adventurers on the same tile remain clickable) */}
                {!hideTokens && dragonHere && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (gestureRef.current.moved || longPressedRef.current) return;
                      onDragonTap();
                    }}
                    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[22] rounded-full transition-transform ${
                      state.phase === 'DRAGON_TURN' ? 'scale-105 ring-3 ring-[#ef233c]' : ''
                    } ${isWizTgt ? 'ring-3 ring-[#f59e0b]' : ''}`}
                    style={{
                      width: `${Math.round(CELL_PX * 1.04)}px`,
                      height: `${Math.round(CELL_PX * 1.04)}px`,
                    }}
                    aria-label="Дракон"
                  >
                    <AssetImg src={getTokenImage('dragon')} alt="Дракон" className="w-full h-full object-contain" />
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 bg-[#c62828] text-[#fffaf0] text-[9px] font-bold px-1.5 py-0.5 rounded border border-[#fffaf0] tabular-nums leading-none whitespace-nowrap">
                      {state.dragon.hp}/4 ХП
                    </span>
                  </button>
                )}

                {/* Units on cell (always rendered ABOVE Dragon so adventurers on the same tile are always selectable) */}
                {!hideTokens && renderUnitsOverlay(
                  unitsHere,
                  selectedUnit?.id ?? null,
                  isUnitDragonTarget,
                  isUnitPendingTarget,
                  (u) => {
                    if (gestureRef.current.moved || longPressedRef.current) return;
                    onUnitTap(u);
                  },
                  (u) => startLongPress(() => onLongPressUnit(u)),
                  clearLongPress
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Floating Zoom / Pan / Peek Controls */}
      <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 z-30">
        <button
          type="button"
          onClick={() => setZoomBy(1.18)}
          aria-label="Увеличить"
          className="sketch-btn w-10 h-10 rounded-lg flex items-center justify-center"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoomBy(0.85)}
          aria-label="Уменьшить"
          className="sketch-btn w-10 h-10 rounded-lg flex items-center justify-center"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={fitBoard}
          aria-label="По центру"
          className="sketch-btn w-10 h-10 rounded-lg flex items-center justify-center"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleHideTokens}
          aria-label={hideTokens ? 'Показать фишки' : 'Скрыть фишки'}
          title={hideTokens ? 'Показать фишки' : 'Посмотреть клетки под фишками'}
          className={`sketch-btn w-10 h-10 rounded-lg flex items-center justify-center ${
            hideTokens ? 'sketch-btn-primary' : ''
          }`}
        >
          {hideTokens ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
});

const EMPTY_UNITS: UnitState[] = [];

function renderUnitsOverlay(
  units: UnitState[],
  selectedId: string | null,
  isDragonTarget: (id: string) => boolean,
  isPendingTarget: (id: string) => boolean,
  onUnitTap: (u: UnitState) => void,
  onLongPressStart: (u: UnitState) => void,
  onLongPressEnd: () => void
) {
  if (units.length === 0) return null;

  return (
    <div className="absolute inset-0 flex items-center justify-center z-[40] pointer-events-none">
      {units.map((u, idx) => {
        const isSelected = u.id === selectedId;
        const dTgt = isDragonTarget(u.id);
        const pTgt = isPendingTarget(u.id);
        // Keep single token tucked neatly into upper-right corner so the dungeon tile art underneath stays clearly visible!
        const offsetX = units.length > 1 ? (idx - (units.length - 1) / 2) * 14 : 11;
        const offsetY = units.length > 1 ? (idx % 2 === 0 ? -8 : 8) : -11;
        const size = u.ridingHorse
          ? Math.round(CELL_PX * 0.84)
          : u.kind === 'goblin'
          ? Math.round(CELL_PX * 0.6)
          : Math.round(CELL_PX * 0.54);

        return (
          <button
            key={u.id}
            type="button"
            onPointerDown={() => onLongPressStart(u)}
            onPointerUp={onLongPressEnd}
            onPointerLeave={onLongPressEnd}
            onClick={(e) => {
              e.stopPropagation();
              onUnitTap(u);
            }}
            style={{
              width: `${size}px`,
              height: `${size}px`,
              transform: `translate3d(${offsetX}px, ${offsetY}px, 0)`,
              zIndex: isSelected ? 50 : 30 + idx,
            }}
            className={`absolute rounded-full pointer-events-auto transition-transform ${
              isSelected ? 'ring-[3px] ring-[#f59e0b] scale-110' : ''
            } ${dTgt ? 'ring-[3px] ring-[#ef233c] anim-pulse-border' : ''} ${
              pTgt ? 'ring-[3px] ring-[#0ea5e9] anim-pulse-border' : ''
            } ${u.cloakTurns > 0 ? 'opacity-60' : ''}`}
            aria-label={u.name}
          >
            {u.ridingHorse ? (
              <div className="relative w-full h-full">
                <AssetImg src={getTokenImage('horse')} alt="Лошадь" className="w-full h-full object-contain drop-shadow" />
                <div className="w-6 h-6 rounded-full overflow-hidden border-[1.5px] border-[#fffaf0] absolute -top-1 -right-1 shadow">
                  <AssetImg src={getTokenImage(u.kind, getColorStub(u.name))} alt={u.name} />
                </div>
              </div>
            ) : (
              <div
                className="w-full h-full rounded-full overflow-hidden border-[1.5px] bg-[#fffaf0] shadow-md"
                style={{
                  borderColor: isSelected ? '#f59e0b' : '#1e1711',
                }}
              >
                <AssetImg
                  src={getTokenImage(u.kind, getColorStub(u.name))}
                  alt={u.name}
                />
              </div>
            )}

            {/* Status badges: HP if >1 or trial step or petrified or poisoned */}
            <div className="absolute -top-1.5 -right-1 flex items-center gap-0.5 pointer-events-none">
              {u.petrifiedTurns > 0 && (
                <span className="bg-[#4b3f33] text-[#fffaf0] text-[8px] font-bold px-1 rounded leading-tight">К</span>
              )}
              {u.poisonedByPlayerId && (
                <span className="bg-[#1b8a44] text-[#fffaf0] text-[8px] font-bold px-1 rounded leading-tight">Я</span>
              )}
              {u.wineSkip > 0 && (
                <span className="bg-[#7e22ce] text-[#fffaf0] text-[8px] font-bold px-1 rounded leading-tight">В</span>
              )}
              {u.trialProgress > 0 && (
                <span className="bg-[#e0a116] text-[#1e1812] text-[8px] font-bold px-1 rounded leading-tight tabular-nums">
                  {['', 'I', 'II', 'III', 'IV'][u.trialProgress] || u.trialProgress}
                </span>
              )}
            </div>
            {u.items.length > 0 && (
              <div className="absolute -bottom-1 -left-1 w-3.5 h-3.5 rounded-full bg-[#1f1914] border border-[#e0a116] overflow-hidden pointer-events-none">
                <ArtifactIcon type={u.items[0].type} />
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

// Helper to recover team color from localized unit name when player lookup isn't threaded directly
function getColorStub(unitName: string): 'red' | 'blue' | 'yellow' | 'green' {
  if (unitName.startsWith('Синий')) return 'blue';
  if (unitName.startsWith('Жёлтый')) return 'yellow';
  if (unitName.startsWith('Зелёный')) return 'green';
  return 'red';
}
