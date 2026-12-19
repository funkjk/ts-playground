export interface GlobalShortcutHandlers {
  onRun: () => void;
  onFocusAi: () => void;
  onEscape?: () => void;
}

export function attachGlobalShortcuts(handlers: GlobalShortcutHandlers): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key === 'Enter') {
      event.preventDefault();
      handlers.onRun();
      return;
    }
    if (mod && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      handlers.onFocusAi();
      return;
    }
    if (event.key === 'Escape') {
      handlers.onEscape?.();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
