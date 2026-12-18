/**
 * Messages brefs après une action (remplace window.alert) : affichés par <UiToastHost> (app.vue) et annoncés aux
 * lecteurs d'écran (role="status" pour une réussite, role="alert" pour une erreur). Les erreurs restent affichées
 * jusqu'à leur fermeture ; les autres disparaissent après 8 secondes, sauf pendant le survol ou le focus.
 */
export type ToastTone = 'success' | 'error' | 'info'

export interface Toast {
  id: number
  tone: ToastTone
  message: string
}

const toasts = ref<Toast[]>([])
let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()
const DURATION = 8000

function dismiss(id: number) {
  clearTimeout(timers.get(id))
  timers.delete(id)
  toasts.value = toasts.value.filter(toast => toast.id !== id)
}

function schedule(id: number) {
  const toast = toasts.value.find(item => item.id === id)
  if (!toast || toast.tone === 'error') return
  clearTimeout(timers.get(id))
  timers.set(id, setTimeout(() => dismiss(id), DURATION))
}

function pause(id: number) {
  clearTimeout(timers.get(id))
  timers.delete(id)
}

function push(tone: ToastTone, message: string) {
  if (!import.meta.client) return
  const id = nextId++
  // Au plus trois messages à la fois : le plus ancien laisse sa place.
  toasts.value = [...toasts.value.slice(-2), { id, tone, message }]
  schedule(id)
}

export function useToastState() {
  return { toasts, dismiss, pause, resume: schedule }
}

export function useToast() {
  return {
    success: (message: string) => push('success', message),
    error: (message: string) => push('error', message),
    info: (message: string) => push('info', message),
  }
}
