import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import App from './App';
// Fontes de texto self-hosted (Onda 6): importadas via JS para o Vite
// emitir os woff2 embutidos no build e incluí-los no precache do PWA.
import '@fontsource/inter/latin-300.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/inter/latin-900.css';
import '@fontsource/work-sans/latin-300.css';
import '@fontsource/work-sans/latin-400.css';
import '@fontsource/work-sans/latin-500.css';
import '@fontsource/work-sans/latin-600.css';
import '@fontsource/work-sans/latin-700.css';
import '@fontsource/work-sans/latin-800.css';
import '@fontsource/work-sans/latin-900.css';
import '@fontsource/noto-sans/latin-300.css';
import '@fontsource/noto-sans/latin-400.css';
import '@fontsource/noto-sans/latin-500.css';
import '@fontsource/noto-sans/latin-600.css';
import '@fontsource/noto-sans/latin-700.css';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

const sentryDsn = import.meta.env.VITE_SENTRY_DSN;
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: import.meta.env.MODE,
    tracesSampleRate: 0.2,
    beforeSend(event) {
      if (event.request?.url) {
        try {
          const u = new URL(event.request.url);
          u.searchParams.delete('token');
          u.searchParams.delete('access_token');
          u.searchParams.delete('apikey');
          event.request.url = u.toString();
        } catch { /* mantém URL original */ }
      }
      if (event.extra) {
        for (const key of Object.keys(event.extra)) {
          if (/token|secret|password|authorization/i.test(key)) {
            event.extra[key] = '[scrubbed]';
          }
        }
      }
      return event;
    },
  });
} else if (import.meta.env.PROD) {
  console.error('[Sentry] VITE_SENTRY_DSN ausente em produção — telemetria de erros desativada.');
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Registra o Service Worker via vite-plugin-pwa (Workbox)
// autoUpdate: o SW se atualiza automaticamente em segundo plano
const updateSW = registerSW({
  // Quando há uma atualização disponível e o usuário recarrega
  onNeedRefresh() {
    // Notificação sutil no topo da tela — sem bloquear o usuário
    const banner = document.createElement('div');
    banner.id = 'pwa-update-banner';
    banner.innerHTML = `
      <span>🔄 Nova versão disponível!</span>
      <button id="pwa-update-btn" onclick="this.closest('#pwa-update-banner').style.display='none'; window.__pwaUpdateSW && window.__pwaUpdateSW(true)">
        Atualizar agora
      </button>
      <button onclick="this.closest('#pwa-update-banner').style.display='none'" style="background:transparent;border:none;color:rgba(255,255,255,0.6);font-size:18px;cursor:pointer;padding:0 4px;line-height:1">×</button>
    `;
    banner.style.cssText = `
      position: fixed; top: 0; left: 0; right: 0; z-index: 99999;
      background: #131B4D; color: white; border-bottom: 2px solid #C59B38;
      display: flex; align-items: center; justify-content: center; gap: 12px;
      padding: 10px 16px; font-size: 13px; font-weight: 600;
      font-family: 'Inter', 'Work Sans', system-ui, sans-serif;
      box-shadow: 0 2px 8px rgba(0,0,0,0.25);
      animation: slideDown 0.3s ease;
    `;
    const btn = banner.querySelector('#pwa-update-btn') as HTMLButtonElement;
    if (btn) {
      btn.style.cssText = `
        background: #E5B84B; color: #080B1A; border: none; border-radius: 6px;
        padding: 6px 12px; font-size: 12px; font-weight: bold; cursor: pointer;
      `;
    }
    document.body.appendChild(banner);
    // Expõe a função de atualização globalmente para o banner
    (window as any).__pwaUpdateSW = updateSW;
  },
  // Quando o app está em modo offline (SW instalado com sucesso)
  onOfflineReady() {
    console.log('App pronto para uso offline.');
  },
  // Erro no registro do SW
  onRegisterError(error) {
    console.error('Erro ao registrar Service Worker:', error);
  },
});