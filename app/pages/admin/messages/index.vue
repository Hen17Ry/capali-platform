<template>
  <div>
    <div class="admin-page-header">
      <h1 class="admin-page-title">{{ $t('admin.messages.title') }}</h1>
      <p class="admin-page-desc">{{ $t('admin.messages.intro') }}</p>
    </div>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <div class="admin-table-wrap">
      <table class="admin-table" role="table" :aria-busy="pending ? 'true' : 'false'">
        <caption class="sr-only">{{ $t('admin.messages.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.messages.columns.mentor') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.messages.columns.mentee') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.messages.columns.status') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.messages.columns.updated') }}</th>
            <th scope="col" role="columnheader"><span class="sr-only">{{ $t('admin.common.actions') }}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="conversation in pageRows" :key="conversation.id" role="row">
            <td role="cell" :data-label="$t('admin.messages.columns.mentor')" class="cell-strong">{{ conversation.mentorName }}</td>
            <td role="cell" :data-label="$t('admin.messages.columns.mentee')">{{ conversation.menteeName }}</td>
            <td role="cell" :data-label="$t('admin.messages.columns.status')"><span class="status" :class="conversation.status === 'closed' ? 'status--neutral' : 'status--success'">{{ conversation.status === 'closed' ? $t('admin.messages.closed') : $t('admin.messages.active') }}</span></td>
            <td role="cell" :data-label="$t('admin.messages.columns.updated')" class="cell-muted"><time :datetime="conversation.updatedAt">{{ format.shortDate(conversation.updatedAt) }}</time></td>
            <td role="cell" :data-label="$t('admin.common.actions')">
              <NuxtLinkLocale :to="`/admin/messages/${conversation.id}`" class="btn btn--ghost btn--sm">{{ $t('admin.messages.open') }}<span class="sr-only"> : {{ conversation.mentorName }} / {{ conversation.menteeName }}</span></NuxtLinkLocale>
            </td>
          </tr>
          <tr v-if="!pending && !conversations.length" role="row"><td role="cell" colspan="5" class="empty-row">{{ $t('admin.messages.empty') }}</td></tr>
        </tbody>
      </table>
    </div>
    <UiPagination v-model:page="page" :total="totalPages" :label="$t('admin.messages.pagination')" />
  </div>
</template>

<script setup lang="ts">
/** Conversations de mentorat (actives et clôturées). L'ouverture d'une conversation est tracée (PD-23). */
definePageMeta({ layout: 'admin' })

interface ConversationRow { id: string, mentorName: string, menteeName: string, status: string, updatedAt: string }
const PER_PAGE = 25

const format = useLocaleFormat()
const { data, pending, error, refresh } = await useFetch<{ data: ConversationRow[] }>('/api/admin/messages')
const conversations = computed(() => data.value?.data ?? [])
const page = ref(1)
const totalPages = computed(() => Math.max(1, Math.ceil(conversations.value.length / PER_PAGE)))
const pageRows = computed(() => conversations.value.slice((page.value - 1) * PER_PAGE, page.value * PER_PAGE))
</script>
