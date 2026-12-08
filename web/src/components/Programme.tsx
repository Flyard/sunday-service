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
import { Button } from '@/components/ui/button'
import type { Chant } from '@/hooks/use-programme'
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
}

export function Programme({ chants, position, onFermer, onOuvrir, onDeplacer, onSupprimer, onAjouter, onCommencer, onVider }: Props) {
  return (
    <section
      aria-label="Programme du culte"
      className="fixed inset-0 z-20 flex flex-col bg-background px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]"
    >
      <header className="mx-auto mb-3 flex w-full max-w-[520px] items-center gap-3">
        <Button variant="secondary" size="icon" className="size-11 rounded-full" onClick={onFermer} aria-label="Fermer">
          <ChevronLeft className="size-6" />
        </Button>
        <h2 className="flex-1 text-[22px] font-semibold">Programme du culte</h2>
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
