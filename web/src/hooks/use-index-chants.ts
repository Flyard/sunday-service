import { useEffect, useState } from 'react'

import { creerIndex, type IndexChants } from '@/lib/chants'
import { OPTIONS_PDF, pdfjsLib } from '@/lib/pdf'

/**
 * Index des chants (titres, tonalités, recherche), voir lib/chants.ts.
 * `version` change à chaque mise à jour de l'index, pour redessiner l'interface.
 * `enPause` : l'indexation en arrière-plan s'arrête pendant la lecture d'un chant.
 */
export function useIndexChants(enPause: () => boolean) {
  const [version, setVersion] = useState(0)
  const [index] = useState<IndexChants>(() =>
    creerIndex({
      pdfjsLib,
      optionsPdf: OPTIONS_PDF,
      enPause,
      onChange: () => setVersion((v) => v + 1),
    }),
  )

  useEffect(() => {
    index.charger().catch((err) => console.warn('Index des chants indisponible', err))
  }, [index])

  return { index, version }
}
