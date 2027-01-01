import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Api } from '../partage/api.ts';
import '@fontsource-variable/archivo/standard.css';
import { App } from './App.tsx';
import './style.css';

declare global {
  interface Window {
    autocare: Api;
  }
}

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
