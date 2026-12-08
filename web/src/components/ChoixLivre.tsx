import { Button } from '@/components/ui/button'
import { LIVRES, type LivreId } from '@/lib/livres'
import { cn } from '@/lib/utils'

export type InfoLivre = { sous: string; absent: boolean }

type Props = {
  actif: boolean
  infos?: Partial<Record<LivreId, InfoLivre>>
  onChoix: (livre: LivreId) => void
  className?: string
}

export function ChoixLivre({ actif, infos, onChoix, className }: Props) {
  return (
    <div className={cn('grid grid-cols-2 gap-[clamp(8px,1.6dvh,14px)]', className)}>
      {LIVRES.map((l) => {
        const info = infos?.[l.id]
        return (
          <Button
            key={l.id}
            onClick={() => onChoix(l.id)}
            className={cn(
              'h-[clamp(54px,8.5dvh,80px)] min-w-0 flex-col gap-0 rounded-[var(--radius)] px-2.5 transition-[transform,opacity] active:scale-[.96]',
              (!actif || info?.absent) && 'opacity-35',
            )}
          >
            <span className="text-[clamp(18px,3dvh,24px)] font-bold tracking-wider uppercase">{l.nom}</span>
            {info?.sous && (
              <span className="max-w-full truncate text-[clamp(12px,1.8dvh,15px)] font-medium opacity-80">
                {info.sous}
              </span>
            )}
          </Button>
        )
      })}
    </div>
  )
}
