import { useState } from 'react'

import { ChoixLivre } from '@/components/ChoixLivre'
import { Pave } from '@/components/Pave'
import type { LivreId } from '@/lib/livres'
import { cn } from '@/lib/utils'

const MAX_CHIFFRES = 4

type Props = {
  onOuvrir: (livre: LivreId, numero: string) => void
}

export function Saisie({ onOuvrir }: Props) {
  const [numero, setNumero] = useState('')
  const [secousse, setSecousse] = useState(0)

  function secouer() {
    setSecousse((n) => n + 1)
    navigator.vibrate?.(60)
  }

  function chiffre(c: string) {
    if (numero.length >= MAX_CHIFFRES) return secouer()
    if (numero === '' && c === '0') return // pas de zéro en tête
    setNumero(numero + c)
  }

  function choisir(livre: LivreId) {
    if (!numero) return secouer()
    onOuvrir(livre, numero)
    setNumero('')
  }

  return (
    <section
      className={cn(
        'flex h-dvh flex-col items-center justify-center gap-[clamp(14px,3dvh,28px)] px-4',
        'pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]',
        // Tablette en paysage : pavé et livres côte à côte
        'landscape:min-[700px]:grid landscape:min-[700px]:grid-cols-[auto_auto] landscape:min-[700px]:content-center landscape:min-[700px]:gap-x-10 landscape:min-[700px]:gap-y-7',
      )}
    >
      <div
        key={secousse}
        className={cn(
          'flex h-[clamp(64px,11dvh,96px)] w-[min(92vw,420px)] items-center justify-center rounded-[var(--radius)] bg-muted tabular-nums',
          'landscape:min-[700px]:col-span-2 landscape:min-[700px]:w-full',
          numero
            ? 'text-[clamp(40px,8dvh,64px)] font-semibold tracking-[.08em]'
            : 'text-[clamp(18px,3dvh,24px)] text-muted-foreground',
          secousse > 0 && 'secoue text-destructive',
        )}
        aria-live="polite"
      >
        {numero || 'Numéro'}
      </div>

      <Pave
        className="w-[min(92vw,420px)] landscape:min-[700px]:w-[min(44vw,400px)]"
        onChiffre={chiffre}
        onEffacer={() => setNumero('')}
        onRetourArriere={() => setNumero((n) => n.slice(0, -1))}
      />

      <ChoixLivre
        className="w-[min(92vw,420px)] landscape:min-[700px]:w-[min(36vw,300px)] landscape:min-[700px]:grid-cols-1 landscape:min-[700px]:content-center"
        actif={numero !== ''}
        onChoix={choisir}
      />
    </section>
  )
}
