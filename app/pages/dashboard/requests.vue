<template>
  <div class="requests-page">
    <header class="page-header">
      <h1 class="page-title">Mes demandes de mentorat</h1>
      <p class="page-subtitle">
        Un mentor a {{ BUSINESS_DAYS }} jours ouvrés pour répondre ; sans réponse, la demande est annulée et vous pouvez en
        solliciter un autre.
      </p>
    </header>

    <div v-if="pending" class="state" aria-busy="true">
      <div v-for="n in 2" :key="n" class="request-card request-card--skeleton" />
    </div>

    <div v-else-if="error" class="state state--error" role="alert">
      {{ apiErrorMessage(error, 'Impossible de charger vos demandes.') }}
      <button type="button" class="btn btn--outline btn--sm" @click="refresh()">Réessayer</button>
    </div>

    <div v-else-if="requests.length === 0" class="state state--empty">
      <p>Vous n'avez encore envoyé aucune demande.</p>
      <NuxtLink to="/dashboard/mentors" class="btn btn--primary">Trouver un mentor</NuxtLink>
    </div>

    <ul v-else class="requests-list">
      <li v-for="request in requests" :key="request.id" class="request-card">
        <div class="request-card__header">
          <img v-if="request.mentor.avatarUrl" :src="request.mentor.avatarUrl" alt="" class="avatar" width="48" height="48" >
          <div v-else class="avatar avatar--placeholder" aria-hidden="true">{{ request.mentor.name[0] }}</div>
          <div class="request-card__who">
            <NuxtLink :to="`/dashboard/mentors/${request.mentor.id}`" class="mentor-name">{{ request.mentor.name }}</NuxtLink>
            <p v-if="request.mentor.currentProfession || request.mentor.cityInFrance" class="mentor-meta">
              {{ [request.mentor.currentProfession, request.mentor.cityInFrance].filter(Boolean).join(' · ') }}
            </p>
          </div>
          <span class="badge" :class="`badge--${request.status}`">{{ statusLabel(request) }}</span>
        </div>

        <p class="request-card__dates">
          Envoyée le {{ formatDate(request.createdAt) }}
          <template v-if="request.status === 'pending'"> · réponse attendue avant le {{ formatDate(request.expiresAt) }}</template>
          <template v-else-if="request.closedAt"> · terminée le {{ formatDate(request.closedAt) }}</template>
        </p>

        <details class="request-card__message">
          <summary>Mon message</summary>
          <p>{{ request.message }}</p>
        </details>

        <p v-if="request.mentorNote && request.status !== 'pending'" class="request-card__note">
          <strong>{{ request.status === 'refused' ? 'Réponse du mentor' : 'Note' }} :</strong> {{ request.mentorNote }}
        </p>
        <p v-if="request.closeReason" class="request-card__note">
          <strong>Motif de clôture{{ request.closedByMe ? ' (vous)' : '' }} :</strong> {{ request.closeReason }}
        </p>

        <div class="request-card__actions">
          <NuxtLink v-if="request.status === 'accepted'" :to="`/dashboard/messages/${request.id}`" class="btn btn--primary btn--sm">
            Ouvrir la conversation
          </NuxtLink>
          <NuxtLink v-else-if="request.status === 'closed'" :to="`/dashboard/messages/${request.id}`" class="btn btn--outline btn--sm">
            Relire la conversation
          </NuxtLink>
          <button
            v-if="request.status === 'pending'"
            type="button"
            class="btn btn--outline btn--sm"
            :disabled="cancelling === request.id"
            @click="cancelRequest(request.id)"
          >
            {{ cancelling === request.id ? 'Annulation…' : 'Annuler la demande' }}
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', title: 'Mes demandes' } as any)
useSeoMeta({ title: 'Mes demandes de mentorat · CAP ALI', robots: 'noindex' })

const BUSINESS_DAYS = 5

interface MyRequest {
  id: string
  status: 'pending' | 'accepted' | 'refused' | 'cancelled' | 'closed'
  message: string
  mentorNote: string | null
  expiresAt: string
  createdAt: string
  updatedAt: string
  closedAt: string | null
  closeReason: string | null
  closedByMe: boolean
  mentor: { id: string, name: string, avatarUrl: string | null, currentProfession: string | null, cityInFrance: string | null }
}

const { data, pending, error, refresh } = await useFetch<{ data: MyRequest[] }>('/api/mentorships/my-requests')
const requests = computed(() => data.value?.data ?? [])
const cancelling = ref<string | null>(null)

const labels: Record<MyRequest['status'], string> = {
  pending: 'En attente',
  accepted: 'Acceptée',
  refused: 'Refusée',
  cancelled: 'Annulée',
  closed: 'Terminée',
}

/** Une demande annulée après sa date limite l'a été par la tâche d'expiration, pas par le membre. */
function statusLabel(request: MyRequest) {
  if (request.status === 'cancelled' && new Date(request.updatedAt) >= new Date(request.expiresAt)) return 'Expirée'
  return labels[request.status]
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
}

async function cancelRequest(id: string) {
  if (!confirm('Annuler cette demande ? Le mentor ne pourra plus y répondre.')) return
  cancelling.value = id
  try {
    await $fetch(`/api/mentorships/${id}/cancel`, { method: 'POST' })
    await refresh()
  }
  catch (err) {
    alert(apiErrorMessage(err, 'Annulation impossible.'))
  }
  finally {
    cancelling.value = null
  }
}
</script>

<style scoped>
.page-header { margin-bottom: var(--space-6); }
.page-title { font-family: var(--font-serif); font-size: var(--text-2xl); color: var(--neutral-900); margin-bottom: var(--space-2); }
.page-subtitle { color: var(--neutral-600); font-size: var(--text-sm); line-height: 1.5; max-width: 60ch; }

.requests-list { display: flex; flex-direction: column; gap: var(--space-4); padding: 0; list-style: none; }
.request-card { padding: var(--space-5); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl); background: var(--neutral-0); }
.request-card--skeleton { height: 140px; background: linear-gradient(90deg, var(--neutral-100), var(--neutral-50), var(--neutral-100)); background-size: 200% 100%; animation: shimmer 1.2s infinite; border: none; margin-bottom: var(--space-4); }
@keyframes shimmer { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .request-card--skeleton { animation: none; } }

.request-card__header { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
.request-card__who { flex: 1; min-width: 0; }
.avatar { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
.avatar--placeholder { display: flex; align-items: center; justify-content: center; background: var(--green-100); color: var(--green-700); font-weight: 700; text-transform: uppercase; }
.mentor-name { font-weight: 700; color: var(--neutral-900); text-decoration: none; }
.mentor-name:hover { color: var(--green-700); text-decoration: underline; }
.mentor-meta { font-size: var(--text-sm); color: var(--neutral-500); }

.badge { font-size: 12px; font-weight: 600; padding: 2px 10px; border-radius: var(--radius-full); white-space: nowrap; }
.badge--pending { background: var(--gold-50); color: var(--gold-800); }
.badge--accepted { background: var(--green-50); color: var(--green-700); }
.badge--refused { background: var(--red-50); color: var(--red-700); }
.badge--cancelled, .badge--closed { background: var(--neutral-100); color: var(--neutral-700); }

.request-card__dates { margin-top: var(--space-3); font-size: var(--text-sm); color: var(--neutral-600); }
.request-card__message { margin-top: var(--space-3); font-size: var(--text-sm); color: var(--neutral-700); }
.request-card__message summary { cursor: pointer; font-weight: 600; color: var(--neutral-800); }
.request-card__message p { margin-top: var(--space-2); white-space: pre-line; line-height: 1.5; }
.request-card__note { margin-top: var(--space-3); padding: var(--space-3); border-radius: var(--radius-md); background: var(--neutral-50); font-size: var(--text-sm); color: var(--neutral-700); }
.request-card__actions { display: flex; gap: var(--space-3); margin-top: var(--space-4); flex-wrap: wrap; }
.request-card__actions:empty { display: none; }

.state { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-3); }
.state--empty, .state--error { padding: var(--space-8); border: 1px dashed var(--neutral-300); border-radius: var(--radius-xl); background: var(--neutral-0); color: var(--neutral-600); }
.state--error { border-color: var(--red-200); color: var(--red-700); }
</style>
