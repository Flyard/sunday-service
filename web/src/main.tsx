import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import { Acces } from './components/Acces'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Acces>
      <App />
    </Acces>
  </StrictMode>,
)

/* Hors ligne (service worker) : nécessite un contexte sécurisé (https:// ou localhost), voir README. */
if ('serviceWorker' in navigator && window.isSecureContext && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker :', err))
}
