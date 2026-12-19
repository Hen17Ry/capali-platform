/**
 * Chargement à la demande du widget Kkiapay (Mobile Money) : le script tiers n'est téléchargé
 * qu'au moment d'un paiement, jamais sur les autres pages. Les paramètres (clé publique, bac à sable,
 * montant en XOF) sont fournis par le serveur.
 */
export interface KkiapayWidgetOptions {
  amount: number
  key: string
  sandbox: boolean
  callback: string
  email?: string
  phone?: string
  name?: string
  data?: string
  /** Référence de la tentative de paiement : Kkiapay la renvoie au webhook, qui rattache ainsi le paiement. */
  partnerId?: string
  theme?: string
}

declare global {
  interface Window {
    openKkiapayWidget?: (options: KkiapayWidgetOptions) => void
  }
}

const KKIAPAY_SCRIPT_URL = 'https://cdn.kkiapay.me/k.js'
let loading: Promise<void> | null = null

function loadScript(): Promise<void> {
  if (import.meta.server) return Promise.resolve()
  if (window.openKkiapayWidget) return Promise.resolve()
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = KKIAPAY_SCRIPT_URL
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => {
        loading = null
        reject(new Error('Le module de paiement Mobile Money n\'a pas pu être chargé.'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}

export function useKkiapay() {
  async function openWidget(options: KkiapayWidgetOptions) {
    await loadScript()
    if (!window.openKkiapayWidget) throw new Error('Le module de paiement Mobile Money est indisponible.')
    window.openKkiapayWidget({ theme: '#1B6B3A', ...options })
  }
  return { openWidget }
}
