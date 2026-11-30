import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureGlobalTemporal } from './domain/temporal.ts';
import App from './App.tsx';
import './index.css';

async function bootstrap() {
  await ensureGlobalTemporal();
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void bootstrap();
