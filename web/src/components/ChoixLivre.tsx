import { Button } from '@/components/ui/button'
import { LIVRES, type LivreId } from '@/lib/livres'
import { cn } from '@/lib/utils'

type Props = {
  actif: boolean
  onChoix: (livre: LivreId) => void
  className?: string
}

export function ChoixLivre({ actif, onChoix, className }: Props) {
  return (
    <div className={cn('grid grid-cols-2 gap-[clamp(8px,1.6dvh,14px)]', className)}>
      {LIVRES.map((l) => (
        <Button
          key={l.id}
          onClick={() => onChoix(l.id)}
          className={cn(
            'h-[clamp(54px,8.5dvh,80px)] rounded-[var(--radius)] text-[clamp(18px,3dvh,24px)] font-bold uppercase tracking-wider transition-[transform,opacity] active:scale-[.96]',
            !actif && 'opacity-35',
          )}
        >
          {l.nom}
        </Button>
      ))}
    </div>
  )
}
