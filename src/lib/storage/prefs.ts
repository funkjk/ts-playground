import type { AiProviderId, GitProviderId, SecretStorageMode } from '$lib/types/domain';

const PREFS_KEY = 'ts-playground:prefs:v1';

export interface PaneLayoutPrefs {
  filesSize: number;
  aiSize: number;
  editorSize: number;
  outputSize: number;
  filesCollapsed: boolean;
  editorCollapsed: boolean;
  outputCollapsed: boolean;
  aiCollapsed: boolean;
}

export interface StoredAiPrefs {
  providerId: AiProviderId;
  baseUrl: string;
  model: string;
  secretStorageMode: SecretStorageMode;
  autoApply: boolean;
  responseLanguage: string;
}

export interface StoredGitPrefs {
  provider: GitProviderId;
  baseUrl: string;
  owner: string;
  repo: string;
  branch: string;
  tokenStorageMode: SecretStorageMode;
}

export interface AppPrefs {
  theme: 'dark' | 'light';
  layout: PaneLayoutPrefs;
  ai: StoredAiPrefs;
  git: StoredGitPrefs;
}

export const DEFAULT_PREFS: AppPrefs = {
  theme: 'dark',
  layout: {
    filesSize: 18,
    aiSize: 28,
    editorSize: 60,
    outputSize: 40,
    filesCollapsed: true,
    editorCollapsed: false,
    outputCollapsed: false,
    aiCollapsed: false,
  },
  ai: {
    providerId: 'openai-compatible',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5-coder:7b',
    secretStorageMode: 'session',
    autoApply: false,
    responseLanguage: 'auto',
  },
  git: {
    provider: 'github',
    baseUrl: 'https://api.github.com',
    owner: '',
    repo: '',
    branch: 'main',
    tokenStorageMode: 'session',
  },
};

export function loadPrefs(): AppPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return structuredClone(DEFAULT_PREFS);
    }
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return structuredClone(DEFAULT_PREFS);
    const parsed = JSON.parse(raw) as Partial<AppPrefs>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      layout: { ...DEFAULT_PREFS.layout, ...(parsed.layout ?? {}) },
      ai: { ...DEFAULT_PREFS.ai, ...(parsed.ai ?? {}) },
      git: { ...DEFAULT_PREFS.git, ...(parsed.git ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}

export function savePrefs(prefs: AppPrefs): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}
