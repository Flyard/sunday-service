import { useState } from 'react'
import { Check, FolderOpen, LoaderCircle, Pencil, Save, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  dateLisible,
  enregistrerCulte,
  listerCultes,
  nomParDefaut,
  renommerCulte,
  supprimerCulte,
  type Culte,
} from '@/lib/cultes'
import { cn } from '@/lib/utils'

const message = (err: unknown) =>
  err instanceof Error && err.name !== 'TypeError' ? err.message : 'Serveur injoignable'

/* ---------- Enregistrer le programme comme culte ---------- */

type PropsEnregistrer = {
  chants: Culte['chants']
  /** Culte chargé ou enregistré en dernier : son nom est proposé. */
  culteCourant: Pick<Culte, 'id' | 'nom'> | null
  onEnregistre: (c: Culte) => void
}

export function BoutonEnregistrer({ chants, culteCourant, onEnregistre }: PropsEnregistrer) {
  const [ouvert, setOuvert] = useState(false)
  const [nom, setNom] = useState('')
  const [envoi, setEnvoi] = useState(false)

  function ouvrir() {
    setNom(culteCourant?.nom ?? nomParDefaut())
    setOuvert(true)
  }

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault()
    if (!nom.trim()) return
    setEnvoi(true)
    try {
      const { culte } = await enregistrerCulte(nom.trim(), chants)
      if (culte) onEnregistre(culte)
      toast(`« ${nom.trim()} » enregistré`)
      setOuvert(false)
    } catch (err) {
      toast(`Enregistrement impossible : ${message(err)}`)
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="icon"
        className="size-11 rounded-full"
        disabled={chants.length === 0}
        onClick={ouvrir}
        aria-label="Enregistrer ce culte"
        title="Enregistrer ce culte"
      >
        <Save className="size-5" />
      </Button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent>
          <form onSubmit={enregistrer} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Enregistrer le culte</DialogTitle>
              <DialogDescription>
                Les {chants.length} chants du programme seront gardés sur le PC, pour tous les appareils. Un culte du
                même nom sera remplacé.
              </DialogDescription>
            </DialogHeader>
            <Input
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              maxLength={80}
              autoFocus
              aria-label="Nom du culte"
              className="h-12 text-base select-text"
            />
            <DialogFooter>
              <Button type="submit" className="h-11" disabled={envoi || !nom.trim()}>
                {envoi && <LoaderCircle className="animate-spin" />}
                Enregistrer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

/* ---------- Liste des cultes enregistrés ---------- */

type PropsListe = {
  culteCourant: Pick<Culte, 'id' | 'nom'> | null
  onCharger: (c: Culte) => void
  onRenomme: (c: Culte) => void
  onSupprime: (id: string) => void
}

export function BoutonCultes({ culteCourant, onCharger, onRenomme, onSupprime }: PropsListe) {
  const [ouvert, setOuvert] = useState(false)
  const [cultes, setCultes] = useState<Culte[] | null>(null)
  const [erreur, setErreur] = useState('')
  const [edition, setEdition] = useState<{ id: string; nom: string } | null>(null)
  const [aSupprimer, setASupprimer] = useState<string | null>(null)

  function ouvrir() {
    setOuvert(true)
    setCultes(null)
    setErreur('')
    setEdition(null)
    setASupprimer(null)
    listerCultes()
      .then(setCultes)
      .catch((err) => setErreur(message(err)))
  }

  async function renommer(e: React.FormEvent) {
    e.preventDefault()
    if (!edition || !edition.nom.trim()) return
    try {
      const r = await renommerCulte(edition.id, edition.nom.trim())
      setCultes(r.cultes)
      if (r.culte) onRenomme(r.culte)
      setEdition(null)
    } catch (err) {
      toast(`Renommage impossible : ${message(err)}`)
    }
  }

  async function supprimer(c: Culte) {
    try {
      setCultes((await supprimerCulte(c.id)).cultes)
      onSupprime(c.id)
      toast(`« ${c.nom} » supprimé`)
    } catch (err) {
      toast(`Suppression impossible : ${message(err)}`)
    } finally {
      setASupprimer(null)
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="icon"
        className="size-11 rounded-full"
        onClick={ouvrir}
        aria-label="Cultes enregistrés"
        title="Cultes enregistrés"
      >
        <FolderOpen className="size-5" />
      </Button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="flex max-h-[85dvh] flex-col gap-3 p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Cultes enregistrés</DialogTitle>
            <DialogDescription>Charger un culte remplace le programme actuel.</DialogDescription>
          </DialogHeader>

          <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1">
            {erreur ? (
              <li className="py-6 text-center text-sm text-muted-foreground">{erreur}</li>
            ) : cultes === null ? (
              <li className="flex justify-center py-6 text-muted-foreground">
                <LoaderCircle className="size-5 animate-spin" />
              </li>
            ) : cultes.length === 0 ? (
              <li className="py-6 text-center text-sm text-muted-foreground">
                Aucun culte enregistré. Utilisez le bouton d’enregistrement du programme.
              </li>
            ) : (
              cultes.map((c) => (
                <li
                  key={c.id}
                  className={cn(
                    'flex items-center gap-1 rounded-[14px] bg-secondary p-1.5 pl-3',
                    c.id === culteCourant?.id && 'outline-2 outline-primary-texte',
                  )}
                >
                  {edition?.id === c.id ? (
                    <form onSubmit={renommer} className="flex flex-1 items-center gap-1">
                      <Input
                        value={edition.nom}
                        onChange={(e) => setEdition({ id: c.id, nom: e.target.value })}
                        onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setEdition(null))}
                        maxLength={80}
                        autoFocus
                        aria-label="Nouveau nom"
                        className="h-10 flex-1 text-base select-text"
                      />
                      <Button type="submit" size="icon" className="size-10" aria-label="Valider le nom">
                        <Check className="size-5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-10"
                        onClick={() => setEdition(null)}
                        aria-label="Annuler"
                      >
                        <X className="size-5" />
                      </Button>
                    </form>
                  ) : aSupprimer === c.id ? (
                    <>
                      <span className="flex-1 text-sm">Supprimer « {c.nom} » ?</span>
                      <Button variant="ghost" className="h-10" onClick={() => setASupprimer(null)}>
                        Annuler
                      </Button>
                      <Button className="h-10 bg-destructive text-white hover:bg-destructive/90" onClick={() => supprimer(c)}>
                        Supprimer
                      </Button>
                    </>
                  ) : (
                    <>
                      <button
                        className="min-w-0 flex-1 py-1 text-left"
                        onClick={() => {
                          onCharger(c)
                          setOuvert(false)
                        }}
                      >
                        <span className="block truncate font-semibold">{c.nom}</span>
                        <span className="block text-xs text-muted-foreground">
                          {c.chants.length} chant{c.chants.length > 1 ? 's' : ''} · {dateLisible(c.date)}
                        </span>
                      </button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-10 text-muted-foreground"
                        onClick={() => setEdition({ id: c.id, nom: c.nom })}
                        aria-label={`Renommer ${c.nom}`}
                      >
                        <Pencil className="size-[18px]" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-10 text-destructive hover:text-destructive"
                        onClick={() => setASupprimer(c.id)}
                        aria-label={`Supprimer ${c.nom}`}
                      >
                        <Trash2 className="size-[18px]" />
                      </Button>
                    </>
                  )}
                </li>
              ))
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
