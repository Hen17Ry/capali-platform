/**
 * Chiffres publics réels (GET /api/public/stats, cache serveur de 10 minutes). Un chiffre vaut null tant qu'il
 * n'atteint pas le seuil de publication : l'interface affiche alors des informations factuelles, jamais un chiffre inventé.
 */
export interface PublicStats {
  members: number | null
  mentors: number | null
  resources: number | null
  events: number | null
  upcomingEvents: number
  mentorships: number | null
  countries: number | null
  minimum: number
}

export function usePublicStats() {
  // Clé partagée : la bannière et la section « impact » de l'accueil font une seule requête.
  return useAsyncData('public-stats', () => $fetch<{ data: PublicStats }>('/api/public/stats').then(response => response.data))
}
