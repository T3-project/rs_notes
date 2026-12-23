export type Language = 'en' | 'vi';
const LANGUAGE_KEY = 'rs_notes.language';

function readLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try { return localStorage.getItem(LANGUAGE_KEY) === 'vi' ? 'vi' : 'en'; }
  catch { return 'en'; }
}

// One language per window, shared by React and callbacks such as file import.
let active = readLanguage();
if (typeof document !== 'undefined') document.documentElement.lang = active;

export function currentLanguage(): Language {
  return active;
}

export function changeLanguage(language: Language) {
  active = language;
  document.documentElement.lang = language;
  try { localStorage.setItem(LANGUAGE_KEY, language); } catch { /* Session only. */ }
}

export function t(en: string, vi: string): string {
  return active === 'vi' ? vi : en;
}
