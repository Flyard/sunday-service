import { useEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { echelleRendu, type PDFDocumentProxy } from '@/lib/pdf'
import { cn } from '@/lib/utils'

type Props = {
  doc: PDFDocumentProxy
  onRetour: () => void
}

type Taille = { largeur: number; hauteur: number }

export function Lecteur({ doc, onRetour }: Props) {
  const [tailles, setTailles] = useState<Taille[]>([])
  const discret = useRetourDiscret()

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
    <section className="min-h-dvh bg-white">
      <Button
        size="icon"
        onClick={onRetour}
        aria-label="Retour"
        className={cn(
          'fixed top-[max(10px,env(safe-area-inset-top))] left-2.5 z-10 size-[46px] rounded-full bg-background/55 text-white backdrop-blur-md transition-opacity duration-300 hover:bg-background/70',
          discret && 'opacity-25',
        )}
      >
        <ChevronLeft className="size-7" />
      </Button>
      {tailles.map((t, i) => (
        <Page key={i} doc={doc} numero={i + 1} taille={t} />
      ))}
    </section>
  )
}

function Page({ doc, numero, taille }: { doc: PDFDocumentProxy; numero: number; taille: Taille }) {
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
    <div ref={bloc} className="w-full bg-white" style={{ aspectRatio: `${taille.largeur} / ${taille.hauteur}` }}>
      <canvas ref={canvas} className={cn('block h-auto w-full', !rendue && 'invisible')} />
    </div>
  )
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
