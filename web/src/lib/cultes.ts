import type { LivreId } from '@/lib/livres'

/** Culte enregistré sur le serveur (tiona/cultes.json), partagé entre les appareils. */
export type Culte = {
  id: string
  nom: string
  date: string
  chants: { livre: LivreId; numero: number }[]
}

async function appel(chemin: string, init?: RequestInit): Promise<{ cultes: Culte[]; culte?: Culte }> {
  const rep = await fetch(`api/cultes${chemin}`, {
    cache: 'no-store',
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (rep.status === 409) throw new ErreurCulte('Un autre culte porte déjà ce nom')
  if (!rep.ok) throw new ErreurCulte(rep.status === 503 ? 'Serveur injoignable (hors ligne)' : 'Le serveur a refusé')
  return rep.json()
}

export class ErreurCulte extends Error {}

export const listerCultes = () => appel('').then((r) => r.cultes)

export const enregistrerCulte = (nom: string, chants: Culte['chants']) =>
  appel('', { method: 'POST', body: JSON.stringify({ nom, chants }) })

export const renommerCulte = (id: string, nom: string) =>
  appel(`/${id}`, { method: 'PATCH', body: JSON.stringify({ nom }) })

export const supprimerCulte = (id: string) => appel(`/${id}`, { method: 'DELETE' })

/** « Culte du 14 décembre » pour le prochain dimanche (ou aujourd'hui si dimanche). */
export function nomParDefaut(maintenant = new Date()) {
  const d = new Date(maintenant)
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7))
  return `Culte du ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`
}

export function dateLisible(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}
