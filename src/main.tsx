import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { AuthProvider } from './context/AuthContext';
import { triggerOneShotChunkReload } from './utils/chunkRecovery';
import './index.css';

// Recover automatically once when a new Vercel deployment invalidates previously loaded JS chunk hashes.
window.addEventListener('vite:preloadError', (event) => {
  if (triggerOneShotChunkReload()) {
    event.preventDefault();
  }
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        void reg.update();
      })
      .catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>
);
