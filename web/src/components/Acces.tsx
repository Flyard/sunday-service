import { useEffect, useState, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Etat = 'verification' | 'ouvert' | 'code'

/**
 * Code d'accès (version en ligne) : si le serveur en demande un (TIONA_CODE),
 * on le tape une fois par appareil, puis un cookie le garde un an.
 * Hors ligne, ou sans code configuré (serveur local), l'app s'ouvre directement.
 */
export function Acces({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<Etat>('verification')
  const [code, setCode] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    fetch('api/session', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { protege: false }))
      .then((s: { protege?: boolean; connecte?: boolean }) => setEtat(s.protege && !s.connecte ? 'code' : 'ouvert'))
      .catch(() => setEtat('ouvert'))
  }, [])

  async function valider(e: React.FormEvent) {
    e.preventDefault()
    if (!code.trim()) return
    setEnvoi(true)
    setErreur('')
    try {
      const rep = await fetch('api/connexion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      })
      if (rep.ok) setEtat('ouvert')
      else setErreur(rep.status === 403 ? 'Code incorrect' : 'Le serveur a refusé, réessayer')
    } catch {
      setErreur('Serveur injoignable')
    } finally {
      setEnvoi(false)
    }
  }

  if (etat === 'ouvert') return children
  if (etat === 'verification') return null

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <form onSubmit={valider} className="flex w-[min(92vw,360px)] flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Tiona</h1>
          <p className="mt-1 text-muted-foreground">Taper le code d’accès. Il est demandé une seule fois sur cet appareil.</p>
        </div>
        <Input
          type="password"
          autoComplete="current-password"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-label="Code d’accès"
          aria-invalid={erreur ? true : undefined}
          className="h-12 text-lg"
        />
        {erreur && (
          <p role="alert" className="text-destructive">
            {erreur}
          </p>
        )}
        <Button type="submit" size="lg" className="h-12 text-base" disabled={envoi || !code.trim()}>
          {envoi && <LoaderCircle className="animate-spin" />}
          Entrer
        </Button>
      </form>
    </main>
  )
}
