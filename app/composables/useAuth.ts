// app/composables/useAuth.ts

// --- Types ---
export interface AuthUser {
  id: string
  name: string
  email: string
  status: string
  isAdmin: boolean
  avatarUrl: string | null
  /** Adresse email confirmée (lien reçu à l'inscription) : requis pour publier et demander un mentor. */
  emailVerified?: boolean
}

interface AuthState {
  user: AuthUser | null
  isAuthenticated: boolean
  isAdmin: boolean
  isMentor: boolean
  isLoading: boolean
}

// ============================================================================
// 1. LE STORE (Responsabilité : Gérer l'état de l'application)
// ============================================================================
export const useAuthStore = () => {
  const authState = useState<AuthState>('auth', () => ({
    user: null,
    isAuthenticated: false,
    isAdmin: false,
    isMentor: false,
    isLoading: true,
  }))

  const setUser = (user: AuthUser) => {
    authState.value.user = user
    authState.value.isAuthenticated = true
    authState.value.isAdmin = user.isAdmin
    authState.value.isMentor = user.status === 'mentor'
  }

  const clearUser = () => {
    authState.value.user = null
    authState.value.isAuthenticated = false
    authState.value.isAdmin = false
    authState.value.isMentor = false
  }

  const setLoading = (loading: boolean) => {
    authState.value.isLoading = loading
  }

  return { state: authState, setUser, clearUser, setLoading }
}

// ============================================================================
// 2. LE SERVICE (Responsabilité : Appels API, Logique métier et Redirections)
// ============================================================================
export const useAuth = () => {
  const store = useAuthStore()

  /**
   * Récupère la session depuis le serveur (Gère SSR et Client)
   */
  const fetchSession = async (): Promise<AuthUser | null> => {
    try {
      const response = await $fetch<{ data: AuthUser }>('/api/auth/me', {
        headers: import.meta.server ? useRequestHeaders(['cookie']) : undefined,
      })
      store.setUser(response.data)
      return response.data
    } catch (error: any) {
      // On ne loggue l'erreur que si ce n'est pas un banal 401 (Non authentifié)
      if (error?.response?.status !== 401) {
        // eslint-disable-next-line no-console
        console.warn('[useAuth] Erreur lors de la récupération de session:', error instanceof Error ? error.message : String(error))
      }
      store.clearUser()
      return null
    }
  }

  /**
   * Initialise l'authentification (exécuté une seule fois par requête)
   */
  const init = async () => {
    if (!store.state.value.isLoading) return
    if (import.meta.server) {
      // Sans cookie de session, inutile d'interroger l'API. On laisse `isLoading` à true pour que le client
      // revérifie après hydratation : les pages mises en cache (SWR) sont rendues sans cookie et ne doivent pas
      // figer un état « déconnecté » chez un visiteur connecté.
      const { cookie } = useRequestHeaders(['cookie'])
      if (!cookie?.includes('capali_session=')) {
        store.clearUser()
        return
      }
    }
    await fetchSession()
    store.setLoading(false)
  }

  /**
   * Inscription par email (PD-02) : même réponse pour une adresse nouvelle ou déjà inscrite, aucune session
   * ouverte. Le membre confirme son adresse par le lien reçu, puis se connecte.
   */
  const register = async (data: Record<string, unknown>) => {
    const response = await $fetch<{ data: { email: string, verificationRequired: boolean } }>(
      '/api/auth/register',
      { method: 'POST', body: data }
    )
    return response.data
  }

  /**
   * Connexion avec email/mot de passe
   */
  const login = async (email: string, password: string, remember = false) => {
    const response = await $fetch<{ data: { user: AuthUser } }>(
      '/api/auth/login',
      { method: 'POST', body: { email, password, remember } }
    )
    store.setUser(response.data.user)
    store.setLoading(false)
    return response.data
  }

  /**
   * Déconnexion (Détruit la session côté serveur et nettoie l'état)
   */
  const logout = async () => {
    // La connexion temps réel est liée à la session : on la ferme sans tentative de reconnexion.
    if (import.meta.client) useWebsocket().disconnect()
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
    } catch (error) {
      // CORRECTION : On log l'erreur réseau même si on force la déconnexion locale
      // eslint-disable-next-line no-console
      console.error('[useAuth] Erreur API lors de la déconnexion réseau:', error)
    } finally {
      store.clearUser()
      store.setLoading(true)
      navigateTo(useLocalePath()('/auth/login'))
    }
  }

  /** Après la suppression du compte : la session n'existe plus côté serveur, on nettoie l'état local. */
  const forgetSession = () => {
    if (import.meta.client) useWebsocket().disconnect()
    store.clearUser()
  }

  return {
    user: computed(() => store.state.value.user),
    isAuthenticated: computed(() => store.state.value.isAuthenticated),
    isAdmin: computed(() => store.state.value.isAdmin),
    isMentor: computed(() => store.state.value.isMentor),
    isLoading: computed(() => store.state.value.isLoading),
    init,
    register,
    login,
    logout,
    forgetSession,
    fetchSession,
  }
}