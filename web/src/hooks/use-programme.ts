import { useCallback, useEffect, useState } from 'react'

import { LIVRES, type LivreId } from '@/lib/livres'

export type Chant = { livre: LivreId; num: string }

const CLE = 'tiona.programme'
const CLE_CULTE = 'tiona.culte'

export type CulteCourant = { id: string; nom: string }

function charger(): Chant[] {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(CLE) ?? 'null')
    if (Array.isArray(p)) {
      return p
        .filter(
          (c) => c && LIVRES.some((l) => l.id === c.livre) && /^[1-9]\d{0,3}$/.test(String(c.num)),
        )
        .map((c) => ({ livre: c.livre, num: String(c.num) }))
    }
  } catch {
    /* programme illisible : on repart de zéro */
  }
  return []
}

/** Programme du culte : liste ordonnée de chants, gardée sur l'appareil (localStorage). */
export function useProgramme() {
  const [chants, setChants] = useState<Chant[]>(charger)

  useEffect(() => {
    try {
      localStorage.setItem(CLE, JSON.stringify(chants))
    } catch {
      /* stockage plein ou navigation privée */
    }
  }, [chants])

  // Culte enregistré dont vient le programme (son nom est proposé à l'enregistrement).
  const [culteCourant, setCulteCourant] = useState<CulteCourant | null>(() => {
    try {
      const c = JSON.parse(localStorage.getItem(CLE_CULTE) ?? 'null')
      return c && typeof c.id === 'string' && typeof c.nom === 'string' ? { id: c.id, nom: c.nom } : null
    } catch {
      return null
    }
  })

  useEffect(() => {
    try {
      if (culteCourant) localStorage.setItem(CLE_CULTE, JSON.stringify(culteCourant))
      else localStorage.removeItem(CLE_CULTE)
    } catch {
      /* stockage plein ou navigation privée */
    }
  }, [culteCourant])

  const contient = useCallback(
    (livre: LivreId, num: string) => chants.some((c) => c.livre === livre && c.num === num),
    [chants],
  )

  return { chants, setChants, contient, culteCourant, setCulteCourant }
}
