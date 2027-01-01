import { GameSettings, GameState, MatchHistoryRecord } from './types';

const KEY_SAVE = 'podzemelye_active_game_v1';
const KEY_HISTORY = 'podzemelye_history_v1';
const KEY_GAMES_COUNT = 'podzemelye_games_count_v1';
const KEY_SETTINGS = 'podzemelye_settings_v1';

export function loadActiveGame(): GameState | null {
  try {
    const raw = localStorage.getItem(KEY_SAVE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !Array.isArray(parsed.grid) || parsed.grid.length !== 11) return null;
    // Старые сохранения могли раздуться из-за вложенных снимков: чистим
    if (raw.length > 1_500_000) {
      parsed.opponentLastTurnSnapshot = null;
      parsed.undoStack = [];
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveGame(state: GameState | null): void {
  try {
    if (!state || state.phase === 'GAME_OVER') {
      localStorage.removeItem(KEY_SAVE);
    } else {
      let json = JSON.stringify(state);
      if (json.length > 1_500_000) {
        json = JSON.stringify({ ...state, opponentLastTurnSnapshot: null, undoStack: state.undoStack.slice(-1) });
      }
      localStorage.setItem(KEY_SAVE, json);
    }
  } catch {
    // Ignore quota/privacy errors
  }
}

export function loadHistory(): MatchHistoryRecord[] {
  try {
    const raw = localStorage.getItem(KEY_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(records: MatchHistoryRecord[]): void {
  try {
    localStorage.setItem(KEY_HISTORY, JSON.stringify(records.slice(0, 40)));
  } catch {
    // Ignore
  }
}

export function loadGamesCount(): number {
  try {
    const raw = localStorage.getItem(KEY_GAMES_COUNT);
    const num = Number(raw || '0');
    return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

export function saveGamesCount(count: number): void {
  try {
    localStorage.setItem(KEY_GAMES_COUNT, String(Math.max(0, Math.floor(count))));
  } catch {
    // Ignore
  }
}

const DEFAULT_SETTINGS: GameSettings = { soundEnabled: true, animationsEnabled: true, darkTheme: false, largeMode: false };

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEY_SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const b = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
    return {
      soundEnabled: b(parsed.soundEnabled, true),
      animationsEnabled: b(parsed.animationsEnabled, true),
      darkTheme: b(parsed.darkTheme, false),
      largeMode: b(parsed.largeMode, false),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function applySettingsToDocument(s: GameSettings): void {
  try {
    const el = document.documentElement;
    el.setAttribute('data-theme', s.darkTheme ? 'dark' : 'light');
    el.setAttribute('data-large', s.largeMode ? 'true' : 'false');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', s.darkTheme ? '#0e0b08' : '#f5f0e6');
  } catch {
    // ignore
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

/** Аварийное восстановление: откат на один ход назад в сохранённой партии (если игра падает на текущем состоянии). */
export function dropBrokenSave(rollback: (s: GameState) => GameState): boolean {
  try {
    const raw = localStorage.getItem(KEY_SAVE);
    if (!raw) return false;
    const st = JSON.parse(raw) as GameState;
    if (st.undoStack && st.undoStack.length > 0) {
      localStorage.setItem(KEY_SAVE, JSON.stringify(rollback(st)));
      return true;
    }
    localStorage.removeItem(KEY_SAVE);
    return false;
  } catch {
    try {
      localStorage.removeItem(KEY_SAVE);
    } catch {
      // ignore
    }
    return false;
  }
}
