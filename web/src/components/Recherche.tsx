import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { IndexChants, InfoChant } from '@/lib/chants'
import { nomLivre } from '@/lib/livres'
import { cn } from '@/lib/utils'

const MAX_RESULTATS = 100

type Props = {
  index: IndexChants
  requete: string
  onRequete: (q: string) => void
  onFermer: () => void
  onChoix: (c: InfoChant) => void
}

export function Recherche({ index, requete, onRequete, onFermer, onChoix }: Props) {
  const champ = useRef<HTMLInputElement>(null)
  useEffect(() => champ.current?.focus(), [])

  const trouves = index.pret && requete.trim() ? index.chercher(requete) : []
  const { faits, total } = index.progression()
  const etatIndex =
    faits < total
      ? `Titres indexés : ${faits} / ${total}. Les autres arrivent en arrière-plan.`
      : `${total} chants disponibles.`

  function choisir(c: InfoChant) {
    champ.current?.blur()
    onChoix(c)
  }

  return (
    <section
      role="dialog"
      aria-label="Recherche"
      className="fixed inset-0 z-20 flex flex-col bg-background px-3 pt-[max(12px,env(safe-area-inset-top))]"
    >
      <div className="mx-auto flex w-full max-w-[640px] gap-2">
        <Input
          ref={champ}
          type="search"
          value={requete}
          onChange={(e) => onRequete(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && trouves[0]) choisir(trouves[0])
            else if (e.key === 'Escape') onFermer()
          }}
          placeholder="Titre ou numéro…"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          className="h-[52px] flex-1 rounded-md border-0 bg-secondary px-4 text-lg select-text md:text-lg dark:bg-secondary"
        />
        <Button
          variant="secondary"
          className="size-[52px] rounded-md text-muted-foreground"
          onClick={onFermer}
          aria-label="Fermer la recherche"
        >
          <X className="size-6" />
        </Button>
      </div>

      <ul className="mx-auto mt-2.5 w-full max-w-[640px] flex-1 overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom))]">
        {!index.pret ? (
          <Etat>Liste des chants indisponible (serveur trop ancien ?).</Etat>
        ) : !requete.trim() ? (
          <Etat>{etatIndex}</Etat>
        ) : trouves.length === 0 ? (
          <Etat>Aucun chant trouvé.</Etat>
        ) : (
          <>
            {trouves.slice(0, MAX_RESULTATS).map((c) => (
              <li key={`${c.livre}/${c.numero}`}>
                <button
                  className="flex w-full items-center gap-3 border-b border-border px-2 py-3 text-left active:bg-secondary"
                  onClick={() => choisir(c)}
                >
                  <Badge className="h-8 w-[104px] rounded-sm text-sm font-bold tracking-wide uppercase tabular-nums">
                    {nomLivre(c.livre)} {c.numero}
                  </Badge>
                  <span
                    className={cn(
                      'min-w-0 flex-1 text-[17px] leading-snug',
                      !c.titre && 'text-muted-foreground italic',
                    )}
                  >
                    {c.titre || (c.titre === null ? 'Titre pas encore indexé' : 'Titre inconnu')}
                  </span>
                  {c.ton && <span className="flex-none text-sm text-muted-foreground">{c.ton}</span>}
                </button>
              </li>
            ))}
            {trouves.length > MAX_RESULTATS && (
              <Etat>… et {trouves.length - MAX_RESULTATS} autres. Précisez la recherche.</Etat>
            )}
          </>
        )}
      </ul>
    </section>
  )
}

function Etat({ children }: { children: React.ReactNode }) {
  return <li className="px-3 py-6 text-center text-[15px] text-muted-foreground">{children}</li>
}
