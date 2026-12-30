import { isTauri } from '@tauri-apps/api/core';
export type Language = 'en' | 'vi';
const LANGUAGE_KEY = 'notes.language.v2';

function readLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = typeof window!=='undefined'&&!isTauri()&&localStorage.getItem(LANGUAGE_KEY);
    if (stored === 'vi' || stored === 'en') return stored;
  } catch { /* Use the system language. */ }
  return navigator.language.toLowerCase().startsWith('vi') ? 'vi' : 'en';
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
  try { if(typeof window!=='undefined'&&!isTauri())localStorage.setItem(LANGUAGE_KEY, language); } catch { /* Session only. */ }
}

export function t(en: string, vi: string): string {
  return active === 'vi' ? vi : en;
}
