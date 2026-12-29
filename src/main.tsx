import '@pleiades/theme/styles.css';
import '@pleiades/ui/styles.css';
import '@pleiades/desktop/styles.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import { invoke } from '@tauri-apps/api/core';
import { changeLanguage } from './lib/i18n';
import { native, PREFERENCES_KEY } from './lib/storage';
import './styles.css';

async function start() {
  if (native) {
    try {
      const saved = await invoke<string | null>('read_preferences');
      if (saved) {
        const { language } = JSON.parse(saved);
        if (language === 'vi' || language === 'en') changeLanguage(language);
        localStorage.setItem(PREFERENCES_KEY, saved);
      }
    } catch (error) { console.error(error); }
  }
  createRoot(document.getElementById('root')!).render(<App />);
}
void start();
