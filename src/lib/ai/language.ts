export interface ResponseLanguageOption {
  value: string;
  label: string;
}

export const AI_RESPONSE_LANGUAGE_OPTIONS: ResponseLanguageOption[] = [
  { value: 'Japanese', label: 'Japanese' },
  { value: 'English', label: 'English' },
  { value: 'Simplified Chinese', label: 'Chinese (Simplified)' },
  { value: 'Traditional Chinese', label: 'Chinese (Traditional)' },
  { value: 'Korean', label: 'Korean' },
  { value: 'Spanish', label: 'Spanish' },
  { value: 'French', label: 'French' },
  { value: 'German', label: 'German' },
  { value: 'Portuguese', label: 'Portuguese' },
];

const FALLBACK_LOCALE_NAMES: Record<string, string> = {
  ja: 'Japanese',
  en: 'English',
  ko: 'Korean',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  it: 'Italian',
  vi: 'Vietnamese',
  th: 'Thai',
  id: 'Indonesian',
};

export function getBrowserLocale(): string {
  if (typeof navigator === 'undefined') return 'en';
  return navigator.languages?.[0] || navigator.language || 'en';
}

export function detectBrowserLanguageName(locale = getBrowserLocale()): string {
  const normalized = locale.trim();
  if (!normalized) return 'English';

  const lower = normalized.toLowerCase();
  if (lower.startsWith('zh')) {
    if (lower.includes('tw') || lower.includes('hk') || lower.includes('mo') || lower.includes('hant')) {
      return 'Traditional Chinese';
    }
    return 'Simplified Chinese';
  }

  const baseLang = lower.split('-')[0] ?? 'en';
  if (FALLBACK_LOCALE_NAMES[baseLang]) {
    return FALLBACK_LOCALE_NAMES[baseLang];
  }

  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const display = new Intl.DisplayNames(['en'], { type: 'language' });
      const resolved = display.of(baseLang);
      if (resolved && resolved.toLowerCase() !== baseLang) {
        return resolved;
      }
    }
  } catch {
    // ignore invalid locale tags
  }

  return 'English';
}

export function resolveResponseLanguage(setting: string, browserLocale?: string): string {
  const trimmed = setting.trim();
  if (!trimmed || trimmed === 'auto') {
    return detectBrowserLanguageName(browserLocale);
  }
  return trimmed;
}

export function buildResponseLanguageInstruction(setting: string, browserLocale?: string): string {
  const languageName = resolveResponseLanguage(setting, browserLocale);
  return `- Always respond in ${languageName} for explanations and conversational text (keep code, identifiers, and technical terms natural).`;
}
