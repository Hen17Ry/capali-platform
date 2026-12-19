/**
 * Centre de notifications (cahier des charges §4.4) : nombre de non lues (badge), dernières notifications pour le
 * menu de la cloche, lecture, « tout marquer comme lu », et arrivée en temps réel par la connexion WebSocket.
 * Le texte est composé dans la langue de l'interface à partir du type et des paramètres (aucun texte stocké).
 */
export interface AppNotification {
  id: string
  type: string
  payload: { link?: string, params?: Record<string, string | number> } | null
  isRead: boolean
  createdAt: string
}

interface NotificationPage {
  data: AppNotification[]
  meta: { total: number, page: number, totalPages: number, unread: number }
}

export function useNotifications() {
  const unread = useState('notifications-unread', () => 0)
  const latest = useState<AppNotification[]>('notifications-latest', () => [])
  const loaded = useState('notifications-loaded', () => false)
  const { t, te } = useI18n()

  async function refresh() {
    try {
      const page = await $fetch<NotificationPage>('/api/notifications', { query: { limit: 8 } })
      latest.value = page.data
      unread.value = page.meta.unread
      loaded.value = true
    }
    catch {
      // Hors connexion ou session expirée : le badge garde sa dernière valeur.
    }
  }

  async function markRead(notification: AppNotification) {
    if (notification.isRead) return
    notification.isRead = true
    unread.value = Math.max(0, unread.value - 1)
    const inList = latest.value.find(item => item.id === notification.id)
    if (inList) inList.isRead = true
    await $fetch(`/api/notifications/${notification.id}/read`, { method: 'PATCH' }).catch(() => undefined)
  }

  async function markAllRead() {
    await $fetch('/api/notifications/read-all', { method: 'POST' })
    unread.value = 0
    for (const item of latest.value) item.isRead = true
  }

  /** Notification reçue en temps réel. */
  function receive(notification: AppNotification) {
    if (latest.value.some(item => item.id === notification.id)) return
    latest.value = [notification, ...latest.value].slice(0, 8)
    unread.value++
  }

  /** Texte de la notification dans la langue de l'interface ; jamais de clé brute. */
  function text(notification: AppNotification): string {
    const params = notification.payload?.params ?? {}
    const base = `notifications.types.${notification.type}`
    const variant = String(params.event ?? params.action ?? params.decision ?? params.kind ?? '')
    if (variant && te(`${base}.${variant}`)) return t(`${base}.${variant}`, params)
    if (te(`${base}.default`)) return t(`${base}.default`, params)
    if (te(base)) return t(base, { name: '', title: '', count: '', ...params })
    return t('notifications.types.default')
  }

  return { unread, latest, loaded, refresh, markRead, markAllRead, receive, text }
}
