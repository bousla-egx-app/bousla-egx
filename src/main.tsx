import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import Gate from './components/Gate';
import { AppProvider } from './store';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Gate>
      <AppProvider>
        <App />
      </AppProvider>
    </Gate>
  </React.StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); });
}
