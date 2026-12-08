import { Delete } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const TOUCHE =
  'h-[clamp(56px,9.5dvh,92px)] rounded-[var(--radius)] text-[clamp(26px,4.6dvh,38px)] font-medium transition-transform active:scale-[.96] active:bg-accent'

type Props = {
  onChiffre: (c: string) => void
  onEffacer: () => void
  onRetourArriere: () => void
  className?: string
}

export function Pave({ onChiffre, onEffacer, onRetourArriere, className }: Props) {
  return (
    <div className={cn('grid grid-cols-3 gap-[clamp(8px,1.6dvh,14px)]', className)}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((c) => (
        <Button key={c} variant="secondary" className={TOUCHE} onClick={() => onChiffre(c)}>
          {c}
        </Button>
      ))}
      <Button
        variant="secondary"
        className={cn(TOUCHE, 'text-[clamp(18px,3dvh,24px)] text-muted-foreground')}
        onClick={onEffacer}
        aria-label="Tout effacer"
      >
        C
      </Button>
      <Button variant="secondary" className={TOUCHE} onClick={() => onChiffre('0')}>
        0
      </Button>
      <Button
        variant="secondary"
        className={cn(TOUCHE, 'text-muted-foreground')}
        onClick={onRetourArriere}
        aria-label="Effacer un chiffre"
      >
        <Delete className="size-[clamp(22px,3.6dvh,30px)]" />
      </Button>
    </div>
  )
}
