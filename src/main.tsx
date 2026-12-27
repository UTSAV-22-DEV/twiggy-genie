import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

import Commerce from './Commerce';
window.addEventListener('hashchange', () => location.reload());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Commerce />
  </StrictMode>
);
