import React from 'react';
import { undoLastTurn } from '../game/engine';
import { dropBrokenSave } from '../game/storage';

interface State {
  failed: boolean;
}

/** Если что-то сломалось, показываем кнопки вместо белого экрана: партия не теряется. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Ошибка приложения', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="h-full w-full flex items-center justify-center p-6 sketch-paper">
        <div className="sketch-card rounded-2xl p-6 max-w-md w-full flex flex-col gap-3 text-center">
          <h1 className="font-display text-2xl font-bold">Что-то пошло не так</h1>
          <p className="text-sm leading-relaxed">Партия сохранена. Нажмите «Продолжить партию». Если ошибка повторяется, откатитесь на один ход назад.</p>
          <button className="sketch-btn sketch-btn-primary rounded-xl min-h-[48px] font-semibold" onClick={() => window.location.reload()}>
            Продолжить партию
          </button>
          <button
            className="sketch-btn rounded-xl min-h-[48px] font-semibold"
            onClick={() => {
              dropBrokenSave(undoLastTurn);
              window.location.reload();
            }}
          >
            Откатить на ход назад и продолжить
          </button>
        </div>
      </div>
    );
  }
}
