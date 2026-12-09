import { useState } from 'react'
import { ListMusic, Monitor, Moon, Search, Sun } from 'lucide-react'

import { ChoixLivre, type InfoLivre } from '@/components/ChoixLivre'
import { Pave } from '@/components/Pave'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { ModeTheme } from '@/hooks/use-theme'
import type { IndexChants } from '@/lib/chants'
import { LIVRES, type LivreId } from '@/lib/livres'
import { cn } from '@/lib/utils'

const MAX_CHIFFRES = 4

// Colonne du téléphone ; en tablette paysage, les lignes du haut couvrent les deux colonnes.
const COLONNE = 'w-[min(92vw,420px)]'
const LARGEUR = cn(COLONNE, 'landscape:min-[700px]:col-span-2 landscape:min-[700px]:w-full')

type Props = {
  /** Renvoie true si le numéro a été pris (ouvert ou ajouté), false pour refuser. */
  onChoix: (livre: LivreId, numero: string) => boolean | Promise<boolean>
  modeAjout: boolean
  nbChants: number
  onOuvrirProgramme: () => void
  onOuvrirRecherche: () => void
  theme: ModeTheme
  onTheme: () => void
  index: IndexChants
}

export function Saisie({ onChoix, modeAjout, nbChants, onOuvrirProgramme, onOuvrirRecherche, theme, onTheme, index }: Props) {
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

  // Titre de chaque livre pour le numéro tapé, avant d'ouvrir le PDF.
  const infos: Partial<Record<LivreId, InfoLivre>> = {}
  if (numero && index.pret) {
    for (const l of LIVRES) {
      const c = index.get(l.id, numero)
      infos[l.id] = { absent: !c, sous: !c ? '—' : c.titre === null ? '…' : c.titre }
    }
  }

  async function choisir(livre: LivreId) {
    if (!numero) return secouer()
    if (await onChoix(livre, numero)) setNumero('')
    else if (modeAjout) secouer()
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
      {modeAjout ? (
        <div
          className={cn(
            LARGEUR,
            'flex items-center justify-between gap-2.5 rounded-md bg-primary/10 py-2 pr-2 pl-4 font-semibold text-primary-texte dark:bg-primary/60',
          )}
        >
          <span>Choisir un numéro puis un livre</span>
          <Button className="h-9 rounded-sm font-bold" onClick={onOuvrirProgramme}>
            Terminé
          </Button>
        </div>
      ) : (
        <div className={cn(LARGEUR, 'flex gap-2.5')}>
          <Button
            variant="secondary"
            className="h-12 flex-1 rounded-md text-[17px] font-semibold active:bg-accent"
            onClick={onOuvrirProgramme}
          >
            <ListMusic className="size-5" />
            Programme du culte
            {nbChants > 0 && (
              <Badge className="h-[26px] min-w-[26px] rounded-full text-[15px] font-bold">{nbChants}</Badge>
            )}
          </Button>
          <Button
            variant="secondary"
            size="icon"
            className="size-12 rounded-md text-muted-foreground active:bg-accent"
            onClick={onOuvrirRecherche}
            aria-label="Rechercher un chant"
          >
            <Search className="size-6" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            className="size-12 rounded-md text-muted-foreground active:bg-accent"
            onClick={onTheme}
            aria-label={`Thème : ${NOMS_THEME[theme]} (toucher pour changer)`}
            title={`Thème : ${NOMS_THEME[theme]}`}
          >
            <IconeTheme theme={theme} />
          </Button>
        </div>
      )}

      <div
        key={secousse}
        className={cn(
          LARGEUR,
          'flex h-[clamp(64px,11dvh,96px)] items-center justify-center rounded-lg bg-muted tabular-nums',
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
        className={cn(COLONNE, 'landscape:min-[700px]:w-[min(44vw,400px)]')}
        onChiffre={chiffre}
        onEffacer={() => setNumero('')}
        onRetourArriere={() => setNumero((n) => n.slice(0, -1))}
      />

      <ChoixLivre
        className={cn(COLONNE, 'landscape:min-[700px]:w-[min(36vw,300px)] landscape:min-[700px]:grid-cols-1 landscape:min-[700px]:content-center')}
        actif={numero !== ''}
        infos={infos}
        onChoix={choisir}
      />
    </section>
  )
}

const NOMS_THEME: Record<ModeTheme, string> = { systeme: 'comme l’appareil', clair: 'clair', sombre: 'sombre' }

function IconeTheme({ theme }: { theme: ModeTheme }) {
  const Icone = theme === 'clair' ? Sun : theme === 'sombre' ? Moon : Monitor
  return <Icone className="size-6" />
}
