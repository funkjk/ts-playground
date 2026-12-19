import type { SecretStorageMode } from '$lib/types/domain';

const SECRET_PREFIX = 'ts-playground:secrets:';
const sessionSecrets = new Map<string, string>();

function canUseLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function saveSecret(key: string, value: string, mode: SecretStorageMode): { persisted: boolean } {
  const trimmed = value.trim();
  if (!trimmed) {
    deleteSecret(key);
    return { persisted: true };
  }

  sessionSecrets.set(key, trimmed);

  if (mode === 'persistent' && canUseLocalStorage()) {
    try {
      window.localStorage.setItem(`${SECRET_PREFIX}${key}`, trimmed);
      return { persisted: true };
    } catch {
      return { persisted: false };
    }
  }

  // Ensure persistent copy is removed if switching to session-only
  if (canUseLocalStorage()) {
    try {
      window.localStorage.removeItem(`${SECRET_PREFIX}${key}`);
    } catch {
      // ignore storage failure
    }
  }
  return { persisted: true };
}

export function loadSecret(key: string): string {
  const mem = sessionSecrets.get(key);
  if (mem !== undefined) return mem;

  if (canUseLocalStorage()) {
    try {
      const stored = window.localStorage.getItem(`${SECRET_PREFIX}${key}`);
      if (stored) {
        sessionSecrets.set(key, stored);
        return stored;
      }
    } catch {
      // ignore storage failure
    }
  }
  return '';
}

export function deleteSecret(key: string): void {
  sessionSecrets.delete(key);
  if (canUseLocalStorage()) {
    try {
      window.localStorage.removeItem(`${SECRET_PREFIX}${key}`);
    } catch {
      // ignore
    }
  }
}

export function hasPersistentSecret(key: string): boolean {
  if (!canUseLocalStorage()) return false;
  try {
    return Boolean(window.localStorage.getItem(`${SECRET_PREFIX}${key}`));
  } catch {
    return false;
  }
}

export function clearAllSessionSecrets(): void {
  sessionSecrets.clear();
}
