import { useCallback, useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'

import { Lecteur } from '@/components/Lecteur'
import { Programme } from '@/components/Programme'
import { Recherche } from '@/components/Recherche'
import { Saisie } from '@/components/Saisie'
import { Toaster } from '@/components/ui/sonner'
import { useIndexChants } from '@/hooks/use-index-chants'
import { useProgramme, type Chant } from '@/hooks/use-programme'
import { useTheme } from '@/hooks/use-theme'
import type { Culte } from '@/lib/cultes'
import { nomLivre, type LivreId } from '@/lib/livres'
import { chargerPdf, type PDFDocumentProxy } from '@/lib/pdf'

/** Écran affiché sous le lecteur (ou seul quand aucun chant n'est ouvert). */
type Vue = 'saisie' | 'ajout' | 'programme' | 'recherche'
/** ok : chant affiché ; echec : PDF introuvable / hors ligne ; remplace : une ouverture plus récente a pris le relais. */
type Resultat = 'ok' | 'echec' | 'remplace'

type Etat = { programme?: boolean; recherche?: boolean; lecture?: boolean } | null
const etatHistorique = () => history.state as Etat

export default function App() {
  const [vue, setVue] = useState<Vue>('saisie')
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [chargement, setChargement] = useState(false)
  const [requete, setRequete] = useState('')
  // Index du chant affiché dans le programme, -1 hors programme (lecture libre).
  const [position, setPosition] = useState(-1)
  const { chants, setChants, contient, culteCourant, setCulteCourant } = useProgramme()
  const theme = useTheme()

  const docRef = useRef<PDFDocumentProxy | null>(null)
  const jeton = useRef(0)
  const { index } = useIndexChants(() => docRef.current !== null)

  const ouvrir = useCallback(
    async (livre: LivreId, numero: string, pos = -1): Promise<Resultat> => {
      const monJeton = ++jeton.current
      setChargement(true)
      try {
        const nouveau = await chargerPdf(livre, numero)
        if (monJeton !== jeton.current) {
          nouveau.destroy()
          return 'remplace'
        }
        index.surDocumentOuvert(nouveau, livre, numero)
        // Passer d'un chant à l'autre ne crée pas d'entrée d'historique :
        // « retour » ramène toujours à l'écran précédent la lecture.
        if (!docRef.current) history.pushState({ lecture: true }, '')
        docRef.current?.destroy()
        docRef.current = nouveau
        setDoc(nouveau)
        setPosition(pos)
        return 'ok'
      } catch (err) {
        if (monJeton !== jeton.current) return 'remplace'
        console.error(err)
        const nom = `${nomLivre(livre)} ${numero}`
        if (err instanceof Error && err.name === 'MissingPDFException') toast(`${nom} introuvable`)
        else if ((err as { status?: number })?.status === 503 || !navigator.onLine)
          toast(`Hors ligne : ${nom} n’a pas encore été ouvert sur cet appareil`)
        else toast('Impossible d’ouvrir ce PDF')
        return 'echec'
      } finally {
        if (monJeton === jeton.current) setChargement(false)
      }
    },
    [index],
  )

  const fermerLecture = useCallback(() => {
    docRef.current?.destroy()
    docRef.current = null
    setDoc(null)
  }, [])

  // Bouton « retour » du téléphone / geste retour : on revient à l'écran noté dans l'historique.
  useEffect(() => {
    const onPop = () => {
      fermerLecture()
      const etat = etatHistorique()
      setVue((v) => (etat?.programme ? 'programme' : etat?.recherche ? 'recherche' : v === 'ajout' ? 'ajout' : 'saisie'))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [fermerLecture])

  useEffect(() => {
    document.body.style.background = doc ? '#fff' : ''
  }, [doc])

  function retour() {
    if (etatHistorique()?.lecture) history.back()
    else fermerLecture()
  }

  function ouvrirEcran(v: 'programme' | 'recherche') {
    if (!etatHistorique()?.[v]) history.pushState({ [v]: true }, '')
    setVue(v)
  }
  function fermerEcran(v: 'programme' | 'recherche') {
    if (etatHistorique()?.[v]) history.back()
    else setVue('saisie')
  }

  /* ---------- Programme du culte ---------- */
  async function allerAuChant(i: number): Promise<Resultat> {
    const c = chants[i]
    if (!c) return 'echec'
    return ouvrir(c.livre, c.num, i)
  }

  async function chantVoisin(sens: -1 | 1) {
    if (position < 0) return
    const cible = position + sens
    if (cible < 0) return void toast('Premier chant du programme')
    if (cible >= chants.length) return void toast('Fin du programme')
    await allerAPartirDe(cible, sens)
  }

  // Un PDF manquant ne doit pas bloquer le culte : on passe au chant d'après.
  async function allerAPartirDe(debut: number, sens: -1 | 1) {
    for (let i = debut; i >= 0 && i < chants.length; i += sens) {
      if ((await allerAuChant(i)) !== 'echec') return
    }
  }

  function ajouter(livre: LivreId, num: string) {
    if (contient(livre, num)) {
      toast(`${nomLivre(livre)} ${num} est déjà dans le programme`)
      return false
    }
    setChants((p) => [...p, { livre, num }])
    toast(`${nomLivre(livre)} ${num} ajouté (n° ${chants.length + 1})`)
    return true
  }

  function chargerCulte(c: Culte) {
    const avant = { chants, culte: culteCourant }
    setChants(c.chants.map((x) => ({ livre: x.livre, num: String(x.numero) })))
    setCulteCourant({ id: c.id, nom: c.nom })
    setPosition(-1)
    toast(`« ${c.nom} » chargé`, {
      id: 'culte',
      action: {
        label: 'Annuler',
        onClick: () => {
          setChants(avant.chants)
          setCulteCourant(avant.culte)
        },
      },
    })
  }

  function deplacer(i: number, sens: -1 | 1) {
    const j = i + sens
    if (j < 0 || j >= chants.length) return
    setChants((p) => {
      const n = [...p]
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })
    setPosition((pos) => (pos === i ? j : pos === j ? i : pos))
  }

  function supprimer(i: number) {
    setChants((p) => p.filter((_, k) => k !== i))
    setPosition((pos) => (pos === i ? -1 : pos > i ? pos - 1 : pos))
  }

  // Clavier (ordinateur, télécommande de présentation)
  const voisinRef = useRef(chantVoisin)
  useEffect(() => {
    voisinRef.current = chantVoisin
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!docRef.current) return
      if (['ArrowRight', 'PageDown'].includes(e.key)) {
        e.preventDefault()
        voisinRef.current(1)
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        voisinRef.current(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const chantCourant: Chant | undefined = position >= 0 ? chants[position] : undefined

  return (
    <>
      <div className={doc ? 'hidden' : undefined}>
        {/* Sous le programme ou la recherche, le pavé reste affiché mais inactif. */}
        <div inert={vue === 'programme' || vue === 'recherche'}>
        <Saisie
          // Changer de mode (ajout / lecture) repart d'un numéro vide.
          key={vue === 'ajout' ? 'ajout' : 'lecture'}
          index={index}
          modeAjout={vue === 'ajout'}
          nbChants={chants.length}
          onOuvrirProgramme={() => ouvrirEcran('programme')}
          onOuvrirRecherche={() => ouvrirEcran('recherche')}
          theme={theme.mode}
          onTheme={() => {
            const m = theme.suivant()
            toast(m === 'systeme' ? 'Thème : comme l’appareil' : `Thème ${m}`, { id: 'theme' })
          }}
          onChoix={async (livre, numero) =>
            vue === 'ajout' ? ajouter(livre, numero) : (await ouvrir(livre, numero)) === 'ok'
          }
        />
        </div>

        {vue === 'programme' && (
          <Programme
            chants={chants}
            position={position}
            onFermer={() => fermerEcran('programme')}
            onOuvrir={allerAuChant}
            onCommencer={() => allerAPartirDe(0, 1)}
            onDeplacer={deplacer}
            onSupprimer={supprimer}
            onAjouter={() => setVue('ajout')}
            onVider={() => {
              setChants([])
              setCulteCourant(null)
              setPosition(-1)
            }}
            index={index}
            culteCourant={culteCourant}
            onCulteCourant={(c) => setCulteCourant(c && { id: c.id, nom: c.nom })}
            onChargerCulte={chargerCulte}
          />
        )}
        {vue === 'recherche' && (
          <Recherche
            index={index}
            requete={requete}
            onRequete={setRequete}
            onFermer={() => fermerEcran('recherche')}
            // L'entrée « recherche » reste dans l'historique : le retour y ramène.
            onChoix={(c) => ouvrir(c.livre, String(c.numero))}
          />
        )}
      </div>

      {doc && (
        <Lecteur
          doc={doc}
          onRetour={retour}
          nav={
            chantCourant && {
              titre: `${nomLivre(chantCourant.livre)} ${chantCourant.num}`,
              rang: position + 1,
              total: chants.length,
              onVoisin: chantVoisin,
            }
          }
        />
      )}

      {chargement && (
        <div className="fixed inset-0 z-30 flex items-center justify-center gap-3 bg-background/80 text-lg text-muted-foreground backdrop-blur-sm">
          <LoaderCircle className="size-6 animate-spin" />
          Chargement…
        </div>
      )}
      {/* En lecture, les messages vont en bas (au-dessus de la barre du programme), sinon en haut. */}
      <Toaster theme={theme.sombre ? 'dark' : 'light'} position={doc ? 'bottom-center' : 'top-center'} offset={doc && chantCourant ? 90 : undefined} />
    </>
  )
}
