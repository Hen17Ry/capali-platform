import { ref } from 'vue'

const unreadMessagesCount = ref(0)
const lastMessage = ref<any>(null)
let socket: WebSocket | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let reconnectAttempts = 0
let wantedOpen = false

/**
 * Notifications temps réel. Le serveur identifie l'utilisateur grâce au cookie de session (HttpOnly) :
 * aucune donnée d'identité n'est transmise dans l'URL.
 */
export const useWebsocket = () => {
  const { isAuthenticated } = useAuth()
  const notifications = useNotifications()

  /** Compteurs relus auprès du serveur (connexion et reconnexion). */
  const refreshCounts = async () => {
    await Promise.all([
      notifications.refresh(),
      $fetch<{ data: Array<{ unreadCount: number }> }>('/api/messages/conversations')
        .then((response) => { unreadMessagesCount.value = response.data.reduce((sum, item) => sum + item.unreadCount, 0) })
        .catch(() => undefined),
    ])
  }

  const scheduleReconnect = () => {
    if (!wantedOpen || reconnectTimer) return
    // Reconnexion progressive (1 s, 2 s, 4 s… jusqu'à 30 s) pour ne pas saturer le serveur après une coupure.
    const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempts)
    reconnectAttempts++
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delay)
  }

  const connect = () => {
    if (!import.meta.client || !isAuthenticated.value || socket) return
    wantedOpen = true

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    socket = new WebSocket(`${protocol}//${window.location.host}/ws`)

    socket.onopen = () => {
      reconnectAttempts = 0
      // Après une coupure : les messages et notifications arrivés entre-temps sont recomptés.
      void refreshCounts()
    }

    socket.onmessage = (event) => {
      if (event.data === 'pong') return
      try {
        const payload = JSON.parse(event.data)
        if (payload.type === 'notification' && payload.data?.id) {
          notifications.receive(payload.data)
          return
        }
        if (payload.type === 'new_message') {
          lastMessage.value = payload.data
          // Incrémente seulement si on n'est pas déjà sur la conversation concernée
          if (!window.location.pathname.includes(`/dashboard/messages/${payload.data.mentorshipId}`)) {
            unreadMessagesCount.value++
          }
        }
      }
      catch {
        // Message illisible : ignoré.
      }
    }

    socket.onclose = () => {
      socket = null
      if (isAuthenticated.value) scheduleReconnect()
    }
  }

  const disconnect = () => {
    wantedOpen = false
    if (reconnectTimer) clearTimeout(reconnectTimer)
    reconnectTimer = null
    socket?.close()
    socket = null
  }

  const resetUnreadCount = () => {
    unreadMessagesCount.value = 0
  }

  return { connect, disconnect, unreadMessagesCount, lastMessage, resetUnreadCount, refreshCounts }
}
