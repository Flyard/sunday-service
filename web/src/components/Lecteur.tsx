import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { echelleRendu, type PDFDocumentProxy } from '@/lib/pdf'
import { cn } from '@/lib/utils'

/** Navigation dans le programme du culte, quand le chant en fait partie. */
export type NavProgramme = {
  titre: string
  rang: number
  total: number
  onVoisin: (sens: -1 | 1) => void
}

type Props = {
  doc: PDFDocumentProxy
  onRetour: () => void
  nav?: NavProgramme
}

type Taille = { largeur: number; hauteur: number }

export function Lecteur({ doc, onRetour, nav }: Props) {
  const [tailles, setTailles] = useState<Taille[]>([])
  const discret = useRetourDiscret()
  const geste = useBalayage(nav?.onVoisin)
  const section = useRef<HTMLElement>(null)
  const ecran = useEcran(section)

  // Taille de chaque page (rapide) pour réserver la place, puis rendu à la demande.
  useEffect(() => {
    let annule = false
    ;(async () => {
      const t: Taille[] = []
      for (let i = 1; i <= doc.numPages; i++) {
        const vp = (await doc.getPage(i)).getViewport({ scale: 1 })
        t.push({ largeur: vp.width, hauteur: vp.height })
      }
      if (!annule) setTailles(t)
    })()
    window.scrollTo(0, 0)
    return () => {
      annule = true
    }
  }, [doc])

  return (
    <section ref={section} className="min-h-dvh bg-white pt-[env(safe-area-inset-top)]">
      <Button
        size="icon"
        onClick={onRetour}
        aria-label="Retour"
        className={cn(
          'fixed top-[max(10px,env(safe-area-inset-top))] left-2.5 z-10 size-[46px] rounded-full bg-voile/55 text-white backdrop-blur-md transition-opacity duration-300 hover:bg-voile/70',
          discret && 'opacity-25',
        )}
      >
        <ChevronLeft className="size-7" />
      </Button>
      <div {...geste}>
        {tailles.map((t, i) => (
          <Page key={i} doc={doc} numero={i + 1} taille={t} largeur={largeurAjustee(t, ecran)} />
        ))}
      </div>
      {nav && (
        <nav
          aria-label="Programme"
          className={cn(
            'fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full bg-voile/70 p-1 text-white backdrop-blur-md transition-opacity duration-300',
            discret && 'opacity-25',
          )}
        >
          <Button
            variant="ghost"
            size="icon"
            className="size-12 rounded-full text-white hover:bg-white/10 hover:text-white"
            disabled={nav.rang === 1}
            onClick={() => nav.onVoisin(-1)}
            aria-label="Chant précédent"
          >
            <ChevronLeft className="size-7" />
          </Button>
          <div className="min-w-[120px] px-1.5 text-center text-[15px] font-semibold whitespace-nowrap tabular-nums">
            {nav.titre}
            <small className="block text-xs font-medium opacity-70">
              {nav.rang} / {nav.total}
            </small>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-12 rounded-full text-white hover:bg-white/10 hover:text-white"
            disabled={nav.rang === nav.total}
            onClick={() => nav.onVoisin(1)}
            aria-label="Chant suivant"
          >
            <ChevronRight className="size-7" />
          </Button>
        </nav>
      )}
    </section>
  )
}

function Page({
  doc,
  numero,
  taille,
  largeur,
}: {
  doc: PDFDocumentProxy
  numero: number
  taille: Taille
  largeur?: number
}) {
  const bloc = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [rendue, setRendue] = useState(false)

  useEffect(() => {
    const el = bloc.current
    if (!el) return
    let annule = false
    let tache: { cancel: () => void } | null = null
    const obs = new IntersectionObserver(
      async ([ent]) => {
        if (!ent.isIntersecting) return
        obs.disconnect()
        const page = await doc.getPage(numero)
        if (annule || !canvas.current) return
        const echelle = echelleRendu(taille.largeur, taille.hauteur, el.clientWidth || window.innerWidth)
        const vp = page.getViewport({ scale: echelle })
        const c = canvas.current
        c.width = Math.floor(vp.width)
        c.height = Math.floor(vp.height)
        const rendu = page.render({ canvasContext: c.getContext('2d')!, viewport: vp })
        tache = rendu
        try {
          await rendu.promise
          if (!annule) setRendue(true)
        } catch {
          /* rendu annulé */
        }
      },
      { rootMargin: '150% 0px' },
    )
    obs.observe(el)
    return () => {
      annule = true
      obs.disconnect()
      tache?.cancel()
    }
  }, [doc, numero, taille])

  return (
    <div
      ref={bloc}
      className="mx-auto w-full bg-white"
      style={{ aspectRatio: `${taille.largeur} / ${taille.hauteur}`, maxWidth: largeur }}
    >
      <canvas ref={canvas} className={cn('block h-auto w-full', !rendue && 'invisible')} />
    </div>
  )
}

type Ecran = { largeur: number; hauteur: number }

/** Taille visible sous la barre d'état, mise à jour à la rotation. */
function useEcran(section: React.RefObject<HTMLElement | null>) {
  const [ecran, setEcran] = useState<Ecran>({ largeur: window.innerWidth, hauteur: window.innerHeight })
  useEffect(() => {
    const mesurer = () => {
      const haut = section.current ? parseFloat(getComputedStyle(section.current).paddingTop) || 0 : 0
      setEcran({ largeur: window.innerWidth, hauteur: window.innerHeight - haut })
    }
    mesurer()
    window.addEventListener('resize', mesurer)
    return () => window.removeEventListener('resize', mesurer)
  }, [section])
  return ecran
}

/**
 * Largeur pour que la page entière tienne à l'écran sans défiler (pratique au piano).
 * Si la page deviendrait trop petite (paysage), on garde la pleine largeur.
 */
function largeurAjustee(t: Taille, ecran: Ecran) {
  const pourTenir = (ecran.hauteur * t.largeur) / t.hauteur
  if (pourTenir >= ecran.largeur) return undefined
  return pourTenir >= ecran.largeur * 0.6 ? pourTenir : undefined
}

/** Le bouton retour s'efface pendant la lecture et réapparaît au toucher. */
function useRetourDiscret() {
  const [discret, setDiscret] = useState(false)
  useEffect(() => {
    let minuterie: ReturnType<typeof setTimeout>
    const reveiller = () => {
      setDiscret(false)
      clearTimeout(minuterie)
      minuterie = setTimeout(() => setDiscret(true), 2500)
    }
    reveiller()
    const evts = ['touchstart', 'scroll', 'mousemove'] as const
    evts.forEach((e) => window.addEventListener(e, reveiller, { passive: true }))
    return () => {
      clearTimeout(minuterie)
      evts.forEach((e) => window.removeEventListener(e, reveiller))
    }
  }, [])
  return discret
}

/**
 * Balayage horizontal d'un doigt : gauche = suivant, droite = précédent.
 * Ignoré pendant un zoom à deux doigts ou quand la page est zoomée.
 */
function useBalayage(onVoisin?: (sens: -1 | 1) => void) {
  const depart = useRef<{ x: number; y: number; t: number } | null>(null)
  if (!onVoisin) return {}
  return {
    onTouchStart(e: React.TouchEvent) {
      if (e.touches.length !== 1) {
        depart.current = null
        return
      }
      const t = e.touches[0]
      depart.current = { x: t.clientX, y: t.clientY, t: Date.now() }
    },
    onTouchMove(e: React.TouchEvent) {
      if (e.touches.length > 1) depart.current = null
    },
    onTouchEnd(e: React.TouchEvent) {
      const d = depart.current
      depart.current = null
      if (!d || e.changedTouches.length !== 1) return
      const t = e.changedTouches[0]
      const dx = t.clientX - d.x
      const dy = t.clientY - d.y
      if ((window.visualViewport?.scale ?? 1) > 1.05) return
      if (Math.abs(dx) > 70 && Math.abs(dx) > 1.8 * Math.abs(dy) && Date.now() - d.t < 700) {
        onVoisin(dx < 0 ? 1 : -1)
      }
    },
  }
}
