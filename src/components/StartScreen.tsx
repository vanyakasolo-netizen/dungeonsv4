import React, { useState } from 'react';
import { Play, RotateCcw, BookOpen, ScrollText, History, Users } from 'lucide-react';
import { TEAM_META } from '../game/catalog';
import { MatchHistoryRecord, PlayerSetupConfig, TeamColor } from '../game/types';
import { AssetImg } from './AssetImg';

const ALL_COLORS: TeamColor[] = ['red', 'blue', 'yellow', 'green'];

interface StartScreenProps {
  hasSavedGame: boolean;
  gamesCount: number;
  history: MatchHistoryRecord[];
  onStartNew: (configs: PlayerSetupConfig[], opts?: { diagonalBeta?: boolean }) => void;
  onResume: () => void;
  onOpenDocs: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  hasSavedGame,
  gamesCount,
  history,
  onStartNew,
  onResume,
  onOpenDocs,
}) => {
  const [count, setCount] = useState<2 | 3 | 4>(2);
  const [diagonalBeta, setDiagonalBeta] = useState(false);
  const [configs, setConfigs] = useState<PlayerSetupConfig[]>([
    { name: 'Красные', color: 'red' },
    { name: 'Синие', color: 'blue' },
    { name: 'Жёлтые', color: 'yellow' },
    { name: 'Зелёные', color: 'green' },
  ]);

  const activeConfigs = configs.slice(0, count);

  const handleCountChange = (next: 2 | 3 | 4) => {
    setCount(next);
  };

  const handleColorPick = (idx: number, nextColor: TeamColor) => {
    setConfigs((prev) => {
      const copy = [...prev];
      const existingIdx = copy.findIndex((c, i) => i !== idx && c.color === nextColor);
      if (existingIdx !== -1) {
        copy[existingIdx] = { ...copy[existingIdx], color: copy[idx].color };
      }
      const prevDefaultName = TEAM_META[copy[idx].color].nameGen;
      const shouldRename = !copy[idx].name.trim() || copy[idx].name === prevDefaultName;
      copy[idx] = {
        ...copy[idx],
        color: nextColor,
        name: shouldRename ? TEAM_META[nextColor].nameGen : copy[idx].name,
      };
      return copy;
    });
  };

  const handleNameChange = (idx: number, name: string) => {
    setConfigs((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], name };
      return copy;
    });
  };

  return (
    <div className="sketch-paper h-full w-full flex flex-col lg:flex-row items-stretch justify-center p-4 lg:p-8 gap-6 overflow-y-auto paper-scroll">
      {/* Left: Atmospheric emblem & preview board backdrop */}
      <div className="flex-1 min-w-0 flex flex-col justify-between sketch-card rounded-xl p-6 lg:p-8 relative overflow-hidden">
        <div className="relative z-10 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <svg viewBox="0 0 64 64" className="w-14 h-14 shrink-0" aria-hidden="true">
              <rect x="4" y="4" width="56" height="56" rx="10" fill="#2f261e" stroke="#c8962e" strokeWidth="3" />
              <path d="M16 48 V28 C16 19 48 19 48 28 V48" fill="#504134" stroke="#f4efe4" strokeWidth="2.5" />
              <path d="M24 48 V32 C24 27 40 27 40 32 V48" fill="#1c1510" stroke="#c8962e" strokeWidth="2" />
              <circle cx="32" cy="18" r="3" fill="#c8962e" />
              <line x1="12" y1="48" x2="52" y2="48" stroke="#f4efe4" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <div>
              <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-[#221d17] leading-none">
                Подземелье
              </h1>
              <p className="text-sm text-[#5c5143] mt-1.5">
                Настольная игра для одного планшета · 2–4 игрока · офлайн
              </p>
            </div>
          </div>

          <p className="text-sm lg:text-base text-[#3b3228] max-w-xl leading-relaxed mt-2">
            Поле 11×11 из 121 закрытой клетки: 9 золотых в центре с логовом дракона и 112 чёрных вокруг. Открывайте комнаты со случайным поворотом, побеждайте монстров и несите артефакты на свою базу.
          </p>
        </div>

        {/* Visual showcase of real extracted sprites */}
        <div className="my-5 grid grid-cols-5 sm:grid-cols-6 gap-2.5 max-w-xl">
          {[
            { src: './assets/cells/dragon_lair.png', label: 'Логово' },
            { src: './assets/cells/trial_lava.png', label: 'Лава' },
            { src: './assets/cells/ice.png', label: 'Лёд' },
            { src: './assets/cells/portal.png', label: 'Портал' },
            { src: './assets/cells/devil.png', label: 'Дьявол' },
            { src: './assets/cells/art_chest.png', label: 'Сундук' },
          ].map((tile) => (
            <div key={tile.src} className="flex flex-col items-center gap-1">
              <div className="w-full aspect-square rounded-md overflow-hidden border-[1.5px] border-[#3b3228] bg-[#2a221b] shadow-sm">
                <AssetImg src={tile.src} alt={tile.label} />
              </div>
              <span className="text-[11px] text-[#5c5143] truncate w-full text-center">{tile.label}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#3b3228]/20">
          <div className="flex items-center gap-4 text-sm text-[#3b3228]">
            <span className="tabular-nums font-semibold">Сыграно партий: {gamesCount}</span>
            <span aria-hidden="true" className="text-[#5c5143]">·</span>
            <span className="text-[#5c5143]">Передача планшета по кругу</span>
          </div>
          <button
            onClick={onOpenDocs}
            className="sketch-btn rounded-lg px-3.5 py-2 text-sm font-medium flex items-center gap-2 min-h-[44px] whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            Правила и APK
          </button>
        </div>

        {/* Short match history */}
        {history.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#3b3228]/15">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5c5143] mb-2">
              <History className="w-3.5 h-3.5" />
              Последние партии
            </div>
            <div className="flex flex-col gap-1.5 max-h-28 overflow-y-auto paper-scroll pr-1">
              {history.slice(0, 5).map((rec) => {
                const dt = new Date(rec.dateIso);
                const dateLabel = dt.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
                return (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 text-xs text-[#3b3228] py-1 border-b border-[#3b3228]/10 last:border-b-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[#5c5143] tabular-nums">{dateLabel}</span>
                      <span className="text-[#5c5143] tabular-nums">{rec.playerCount} игр.</span>
                      <span className="font-semibold truncate" style={{ color: TEAM_META[rec.winnerColor].text }}>
                        Победитель: {rec.winnerName}
                      </span>
                      {rec.surrendered && <span className="text-[#a93226]">(сдался)</span>}
                      {rec.mutualEnd && <span className="text-[#5c5143]">(договор)</span>}
                    </div>
                    <span className="font-semibold tabular-nums shrink-0">{rec.winnerScore} ПО</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right: Party Setup */}
      <div className="w-full lg:w-[400px] shrink-0 sketch-card rounded-xl p-6 flex flex-col justify-between gap-5">
        <div className="flex flex-col gap-5">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#3b3228] mb-2.5">
              <Users className="w-4 h-4" />
              Количество игроков
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([2, 3, 4] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => handleCountChange(n)}
                  className={`min-h-[46px] rounded-lg font-semibold text-base tabular-nums transition-colors border-[1.5px] ${
                    count === n
                      ? 'bg-[#3b3228] text-[#fcf9f2] border-[#221d17]'
                      : 'bg-[#fcf9f2] text-[#221d17] border-[#3b3228]/50 hover:bg-[#ebe3d3]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#3b3228]">
              <ScrollText className="w-4 h-4" />
              Команды (цвет и имя)
            </div>
            {activeConfigs.map((cfg, idx) => {
              const tMeta = TEAM_META[cfg.color];
              return (
                <div
                  key={idx}
                  className="flex flex-col gap-2 p-2.5 rounded-lg border border-[#3b3228]/35"
                  style={{ backgroundColor: tMeta.light }}
                >
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-full overflow-hidden border-[1.5px] border-[#3b3228] bg-[#fcf9f2] shrink-0">
                      <AssetImg src={`./assets/tokens/warrior_${cfg.color}.png`} alt={tMeta.name} />
                    </div>
                    <input
                      type="text"
                      value={cfg.name}
                      maxLength={18}
                      onChange={(e) => handleNameChange(idx, e.target.value)}
                      placeholder={`Игрок ${idx + 1}`}
                      className="flex-1 min-w-0 bg-[#fcf9f2] border border-[#3b3228]/50 rounded-md px-3 py-2 text-sm font-medium text-[#221d17] focus:outline-none focus:border-[#221d17] min-h-[44px]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {ALL_COLORS.map((col) => {
                      const active = cfg.color === col;
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => handleColorPick(idx, col)}
                          aria-label={`Выбрать цвет ${TEAM_META[col].name}`}
                          className={`flex-1 h-8 rounded-md text-xs font-medium transition-transform border-[1.5px] ${
                            active ? 'scale-[1.03] border-[#221d17] font-bold' : 'border-transparent opacity-70 hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: TEAM_META[col].hex,
                            color: '#fcf9f2',
                          }}
                        >
                          {TEAM_META[col].name.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
          <input type="checkbox" checked={diagonalBeta} onChange={(e) => setDiagonalBeta(e.target.checked)} className="w-5 h-5" />
          <span>Бета-тест: все герои и дракон ходят по диагонали</span>
        </label>

        <div className="flex flex-col gap-2.5 pt-2">
          <button
            onClick={() => onStartNew(activeConfigs, { diagonalBeta })}
            className="sketch-btn sketch-btn-primary w-full min-h-[52px] rounded-xl text-base font-bold flex items-center justify-center gap-2"
          >
            <Play className="w-5 h-5 fill-current" />
            Начать партию
          </button>

          {hasSavedGame && (
            <button
              onClick={onResume}
              className="sketch-btn w-full min-h-[46px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Продолжить сохранённую
            </button>
          )}

          <p className="text-[11px] text-[#5c5143] text-center">
            Короткое нажатие — ход · Долгое нажатие — карточка правила
          </p>
        </div>
      </div>
    </div>
  );
};
