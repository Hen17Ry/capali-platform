/**
 * Confirmation accessible (remplace window.confirm et window.prompt) : une fenêtre <dialog> unique, rendue par
 * <UiConfirmHost> dans app.vue, et une promesse résolue par le choix de l'utilisateur.
 *
 *   const confirm = useConfirm()
 *   if (!(await confirm({ title, message, confirmLabel, tone: 'danger' }))) return
 *   const reason = await confirm.prompt({ title, label, required: true })   // texte saisi, ou null si annulé
 *
 * `requireText` impose de recopier un texte (nom, adresse) avant une action irréversible : le bouton reste
 * désactivé tant que la saisie ne correspond pas.
 */
export interface ConfirmOptions {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
  /** Texte à recopier pour confirmer (action irréversible). */
  requireText?: string
}

export interface PromptOptions extends Omit<ConfirmOptions, 'requireText'> {
  label: string
  hint?: string
  value?: string
  placeholder?: string
  type?: 'text' | 'url' | 'email' | 'password'
  multiline?: boolean
  required?: boolean
  maxlength?: number
}

export type ConfirmRequest =
  | ({ kind: 'confirm' } & ConfirmOptions)
  | ({ kind: 'prompt' } & PromptOptions)

interface ActiveRequest {
  request: ConfirmRequest
  resolve: (value: boolean | string | null) => void
}

// État propre au navigateur : une fenêtre ne s'ouvre qu'à la suite d'une action de l'utilisateur.
const active = shallowRef<ActiveRequest | null>(null)

function ask(request: ConfirmRequest) {
  if (!import.meta.client) return Promise.resolve(request.kind === 'confirm' ? false : null)
  // Une nouvelle demande remplace la précédente, considérée comme annulée.
  active.value?.resolve(request.kind === 'confirm' ? false : null)
  return new Promise<boolean | string | null>((resolve) => {
    active.value = { request, resolve }
  })
}

export function useConfirmState() {
  return {
    active,
    settle(value: boolean | string | null) {
      const current = active.value
      active.value = null
      current?.resolve(value)
    },
  }
}

export function useConfirm() {
  const confirm = (options: ConfirmOptions) => ask({ kind: 'confirm', ...options }) as Promise<boolean>
  confirm.prompt = (options: PromptOptions) => ask({ kind: 'prompt', ...options }) as Promise<string | null>
  return confirm
}
