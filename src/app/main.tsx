import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BRAND } from '../shared/config';

// Phase 2 shell placeholder: replaced by the real app shell in task 2.5.
function App() {
  const desktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 48 }}>
      <h1 style={{ fontWeight: 500 }}>{BRAND.name}</h1>
      <p>{desktop ? 'Builder coming in Phase 2.' : 'Portfolio creation and editing are available on desktop.'}</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
