/** Libellés des profils d'utilisateur (enum `user_status`), pour l'affichage. */
export const USER_STATUS_LABELS: Record<string, string> = {
  predeparture: 'Pré-départ',
  newcomer: 'Nouvel arrivant',
  installed: 'Installé(e)',
  mentor: 'Mentor',
}

export function userStatusLabel(status: string | null | undefined): string {
  return status ? USER_STATUS_LABELS[status] ?? status : '—'
}
