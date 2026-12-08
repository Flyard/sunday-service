export const LIVRES = [
  { id: 'antema', nom: 'Antema' },
  { id: 'ff', nom: 'FF' },
  { id: 'ffpm', nom: 'FFPM' },
  { id: 'tsanta', nom: 'Tsanta' },
] as const

export type LivreId = (typeof LIVRES)[number]['id']

export function nomLivre(id: LivreId) {
  return LIVRES.find((l) => l.id === id)?.nom ?? id.toUpperCase()
}
