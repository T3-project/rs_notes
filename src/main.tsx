import '@pleiades/theme/styles.css';
import '@pleiades/ui/styles.css';
import '@pleiades/desktop/styles.css';
import { createRoot } from 'react-dom/client';
import App from './App';
import { changeLanguage } from './lib/i18n';
import { preferences } from './lib/storage';
import './styles.css';

async function start() {
  const p = await preferences();
  if (p?.language === 'vi' || p?.language === 'en') changeLanguage(p.language);
  createRoot(document.getElementById('root')!).render(<App />);
}
void start().catch((error) => {
  const root = document.getElementById('root')!;
  root.textContent = String(error);
  const retry = document.createElement('button');
  retry.textContent = 'Retry / Thử lại';
  retry.onclick = () => location.reload();
  root.append(retry);
});
