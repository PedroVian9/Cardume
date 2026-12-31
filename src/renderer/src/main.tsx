import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { TelaSegura } from './components/ui/tela-segura';
import './styles.css';

// Os botões da janela (Windows/Linux) ficam sobre a barra de título: o CSS reserva o espaço deles.
const ua = navigator.userAgent;
document.documentElement.classList.add(ua.includes('Mac') ? 'os-mac' : ua.includes('Windows') ? 'os-win' : 'os-linux');

// Preferências de quando o app se chamava Orca: orca.* → cardume.*.
for (const k of Object.keys(localStorage)) {
  if (!k.startsWith('orca.')) continue;
  const nova = 'cardume.' + k.slice('orca.'.length);
  if (localStorage.getItem(nova) === null) localStorage.setItem(nova, localStorage.getItem(k)!);
  localStorage.removeItem(k);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TelaSegura><App /></TelaSegura>
  </StrictMode>,
);
