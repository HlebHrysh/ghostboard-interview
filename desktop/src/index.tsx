import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import App from './App';
import { HudErrorBoundary } from './hud/HudErrorBoundary';
import './index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('[Ghostboard Desktop] Failed to find root element mounting container');
}

const root = createRoot(container);
root.render(
  <React.StrictMode>
    <HudErrorBoundary>
      <App />
    </HudErrorBoundary>
  </React.StrictMode>
);
