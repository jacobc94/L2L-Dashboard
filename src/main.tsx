import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { Root } from './components/DemoSandbox';
import { StoreProvider } from './store';
import { ThemeProvider } from './theme';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <StoreProvider>
        <Root />
      </StoreProvider>
    </ThemeProvider>
  </StrictMode>
);
