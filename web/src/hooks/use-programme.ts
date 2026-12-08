import { useCallback, useEffect, useState } from 'react'

import { LIVRES, type LivreId } from '@/lib/livres'

export type Chant = { livre: LivreId; num: string }

const CLE = 'tiona.programme'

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

  const contient = useCallback(
    (livre: LivreId, num: string) => chants.some((c) => c.livre === livre && c.num === num),
    [chants],
  )

  return { chants, setChants, contient }
}
