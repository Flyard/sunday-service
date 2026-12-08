import { Toaster as Sonner, type ToasterProps } from 'sonner'

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      // Les messages ne bloquent pas les boutons qu'ils recouvrent (seul « Annuler » reste cliquable).
      toastOptions={{ duration: 2600, classNames: { toast: 'pointer-events-none', actionButton: 'pointer-events-auto' } }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
