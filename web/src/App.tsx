import { useCallback, useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'

import { Lecteur } from '@/components/Lecteur'
import { Saisie } from '@/components/Saisie'
import { Toaster } from '@/components/ui/sonner'
import { nomLivre, type LivreId } from '@/lib/livres'
import { chargerPdf, type PDFDocumentProxy } from '@/lib/pdf'

export default function App() {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [chargement, setChargement] = useState(false)
  const jeton = useRef(0)

  const ouvrir = useCallback(async (livre: LivreId, numero: string) => {
    const monJeton = ++jeton.current
    setChargement(true)
    try {
      const nouveau = await chargerPdf(livre, numero)
      if (monJeton !== jeton.current) {
        nouveau.destroy()
        return
      }
      setDoc((ancien) => {
        ancien?.destroy()
        return nouveau
      })
      history.pushState({ lecture: true }, '')
    } catch (err) {
      console.error(err)
      const introuvable = err instanceof Error && err.name === 'MissingPDFException'
      toast(introuvable ? `${nomLivre(livre)} ${numero} introuvable` : 'Impossible d’ouvrir ce PDF')
    } finally {
      if (monJeton === jeton.current) setChargement(false)
    }
  }, [])

  const fermer = useCallback(() => {
    setDoc((ancien) => {
      ancien?.destroy()
      return null
    })
  }, [])

  // Bouton « retour » du téléphone / geste retour
  useEffect(() => {
    const onPop = () => fermer()
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [fermer])

  useEffect(() => {
    document.body.style.background = doc ? '#fff' : ''
  }, [doc])

  function retour() {
    if (history.state?.lecture) history.back()
    else fermer()
  }

  return (
    <>
      {doc ? <Lecteur doc={doc} onRetour={retour} /> : <Saisie onOuvrir={ouvrir} />}
      {chargement && (
        <div className="fixed inset-0 z-30 flex items-center justify-center gap-3 bg-background/80 text-lg text-muted-foreground backdrop-blur-sm">
          <LoaderCircle className="size-6 animate-spin" />
          Chargement…
        </div>
      )}
      <Toaster position="bottom-center" />
    </>
  )
}
