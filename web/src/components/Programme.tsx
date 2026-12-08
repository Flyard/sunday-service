import { ArrowDown, ArrowUp, ChevronLeft, Play, Plus, X } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { BoutonCultes, BoutonEnregistrer } from '@/components/Cultes'
import { Button } from '@/components/ui/button'
import type { Chant } from '@/hooks/use-programme'
import type { IndexChants } from '@/lib/chants'
import type { Culte } from '@/lib/cultes'
import { nomLivre } from '@/lib/livres'
import { cn } from '@/lib/utils'

type Props = {
  chants: Chant[]
  position: number
  onFermer: () => void
  onOuvrir: (i: number) => void
  onDeplacer: (i: number, sens: -1 | 1) => void
  onSupprimer: (i: number) => void
  onAjouter: () => void
  onCommencer: () => void
  onVider: () => void
  index: IndexChants
  culteCourant: Pick<Culte, 'id' | 'nom'> | null
  onCulteCourant: (c: Pick<Culte, 'id' | 'nom'> | null) => void
  onChargerCulte: (c: Culte) => void
}

export function Programme({ chants, position, onFermer, onOuvrir, onDeplacer, onSupprimer, onAjouter, onCommencer, onVider, index, culteCourant, onCulteCourant, onChargerCulte }: Props) {
  return (
    <section
      aria-label="Programme du culte"
      className="fixed inset-0 z-20 flex flex-col bg-background px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]"
    >
      <header className="mx-auto mb-3 flex w-full max-w-[520px] items-center gap-3">
        <Button variant="secondary" size="icon" className="size-11 rounded-full" onClick={onFermer} aria-label="Fermer">
          <ChevronLeft className="size-6" />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg leading-tight font-semibold">Programme du culte</h2>
          {culteCourant && <p className="truncate text-sm text-muted-foreground">{culteCourant.nom}</p>}
        </div>
        <BoutonEnregistrer
          chants={chants.map((c) => ({ livre: c.livre, numero: Number(c.num) }))}
          culteCourant={culteCourant}
          onEnregistre={onCulteCourant}
        />
        <BoutonCultes
          culteCourant={culteCourant}
          onCharger={onChargerCulte}
          onRenomme={(c) => c.id === culteCourant?.id && onCulteCourant(c)}
          onSupprime={(id) => id === culteCourant?.id && onCulteCourant(null)}
        />
      </header>

      <ol className="mx-auto flex w-full max-w-[520px] flex-1 flex-col gap-2 overflow-y-auto">
        {chants.length === 0 ? (
          <li className="px-4 py-10 text-center leading-relaxed text-muted-foreground">
            Aucun chant pour l’instant. Touchez « Ajouter » puis tapez les numéros dans l’ordre du culte.
          </li>
        ) : (
          chants.map((c, i) => (
            <li
              key={`${c.livre}-${c.num}`}
              className={cn(
                'flex items-center gap-1.5 rounded-[14px] bg-secondary p-1.5',
                i === position && 'outline-2 outline-primary-texte',
              )}
            >
              <Button
                variant="ghost"
                className="h-12 flex-1 justify-start gap-3 rounded-[10px] px-2.5 text-[19px] font-semibold active:bg-accent"
                onClick={() => onOuvrir(i)}
              >
                <span className="min-w-[1.6em] font-medium text-muted-foreground tabular-nums">{i + 1}.</span>
                <span className="tracking-wide text-primary-texte uppercase">{nomLivre(c.livre)}</span>
                <span>{c.num}</span>
                <Tonalites info={index.get(c.livre, c.num)} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-[42px] text-muted-foreground"
                disabled={i === 0}
                onClick={() => onDeplacer(i, -1)}
                aria-label="Monter"
              >
                <ArrowUp className="size-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-[42px] text-muted-foreground"
                disabled={i === chants.length - 1}
                onClick={() => onDeplacer(i, 1)}
                aria-label="Descendre"
              >
                <ArrowDown className="size-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-[42px] text-destructive hover:text-destructive"
                onClick={() => onSupprimer(i)}
                aria-label="Retirer"
              >
                <X className="size-5" />
              </Button>
            </li>
          ))
        )}
      </ol>

      <footer className="mx-auto mt-3 grid w-full max-w-[520px] grid-cols-2 gap-2.5">
        <Button variant="secondary" className="h-[54px] rounded-[14px] text-lg font-bold" onClick={onAjouter}>
          <Plus className="size-5" /> Ajouter
        </Button>
        <Button
          className="h-[54px] rounded-[14px] text-lg font-bold"
          disabled={chants.length === 0}
          onClick={onCommencer}
        >
          Commencer <Play className="size-5" />
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              className={cn('col-span-2 h-10 text-[15px] text-destructive hover:text-destructive', !chants.length && 'invisible')}
            >
              Vider le programme
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Vider le programme ?</AlertDialogTitle>
              <AlertDialogDescription>
                Les {chants.length} chants seront retirés de cet appareil.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annuler</AlertDialogCancel>
              <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={onVider}>
                Tout effacer
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </footer>
    </section>
  )
}

/** Tonalité(s) à droite d'un chant : « G », ou « (1): F » / « (2): Eb » pour un chant à versions. */
function Tonalites({ info }: { info?: { ton: string; tons: string[] } }) {
  if (!info) return null
  if (info.tons.length > 1) {
    return (
      <span className="ml-auto flex flex-col items-end text-[13px] leading-tight font-medium text-muted-foreground tabular-nums">
        {info.tons.map((t, k) => (
          <span key={k}>
            ({k + 1}): <span className="font-semibold text-foreground">{t || '?'}</span>
          </span>
        ))}
      </span>
    )
  }
  if (!info.ton) return null
  return <span className="ml-auto text-base font-semibold text-muted-foreground">{info.ton}</span>
}
