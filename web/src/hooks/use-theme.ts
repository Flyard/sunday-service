import { useCallback, useEffect, useState } from 'react'

export type ModeTheme = 'systeme' | 'clair' | 'sombre'

const CLE = 'tiona.theme'
const MODES: ModeTheme[] = ['systeme', 'clair', 'sombre']
const sombreSysteme = () => window.matchMedia('(prefers-color-scheme: dark)')

function lire(): ModeTheme {
  try {
    const m = localStorage.getItem(CLE)
    if (m === 'clair' || m === 'sombre' || m === 'systeme') return m
  } catch {
    /* stockage indisponible */
  }
  return 'systeme'
}

/** Applique le thème sur <html> (classe .dark) et la couleur de la barre du navigateur. */
export function appliquerTheme(sombre: boolean) {
  document.documentElement.classList.toggle('dark', sombre)
  document.documentElement.style.colorScheme = sombre ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sombre ? '#14161a' : '#f3f5f7')
}

/** Mode clair / sombre : suit l'appareil par défaut, ou un choix gardé sur l'appareil. */
export function useTheme() {
  const [mode, setMode] = useState<ModeTheme>(lire)
  const [systemeSombre, setSystemeSombre] = useState(() => sombreSysteme().matches)
  const sombre = mode === 'sombre' || (mode === 'systeme' && systemeSombre)

  useEffect(() => {
    const mq = sombreSysteme()
    const onChange = () => setSystemeSombre(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => appliquerTheme(sombre), [sombre])

  useEffect(() => {
    try {
      localStorage.setItem(CLE, mode)
    } catch {
      /* stockage indisponible */
    }
  }, [mode])

  /** Passe au mode suivant (système → clair → sombre) et le renvoie. */
  const suivant = useCallback(() => {
    const m = MODES[(MODES.indexOf(mode) + 1) % MODES.length]
    setMode(m)
    return m
  }, [mode])

  return { mode, sombre, suivant }
}
