import { loadPrefs, savePrefs, type AppPrefs } from '$lib/storage/prefs';

export type OutputTab = 'console' | 'preview' | 'problems' | 'ssr' | 'api';
export type MobilePane = 'files' | 'editor' | 'output' | 'ai';

class UiState {
  prefs = $state<AppPrefs>(loadPrefs());
  activeOutputTab = $state<OutputTab>('console');
  activeMobilePane = $state<MobilePane>('editor');
  isMobileViewport = $state(false);

  aiSettingsOpen = $state(false);
  snippetsDialogOpen = $state(false);
  workspacesDialogTab = $state<'workspaces' | 'templates'>('workspaces');
  gitSyncDialogOpen = $state(false);
  aiInputFocusNonce = $state(0);

  openWorkspacesDialog(tab: 'workspaces' | 'templates' = 'workspaces'): void {
    this.workspacesDialogTab = tab;
    this.snippetsDialogOpen = true;
  }

  get theme(): 'dark' | 'light' {
    return this.prefs.theme;
  }

  setTheme(next: 'dark' | 'light'): void {
    this.prefs.theme = next;
    this.persist();
  }

  toggleTheme(): 'dark' | 'light' {
    const next = this.prefs.theme === 'dark' ? 'light' : 'dark';
    this.setTheme(next);
    return next;
  }

  setPaneCollapsed(pane: 'files' | 'editor' | 'output' | 'ai', collapsed: boolean): void {
    const key = `${pane}Collapsed` as const;
    if (this.prefs.layout[key] !== collapsed) {
      this.prefs.layout[key] = collapsed;
      this.persist();
    }
  }

  requestFocusAi(): void {
    this.prefs.layout.aiCollapsed = false;
    this.activeMobilePane = 'ai';
    this.aiInputFocusNonce += 1;
    this.persist();
  }

  persist(): void {
    savePrefs(this.prefs);
  }
}

export const uiState = new UiState();
