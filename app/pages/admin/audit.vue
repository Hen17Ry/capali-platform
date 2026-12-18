<template>
  <div>
    <div class="admin-page-header">
      <h1 class="admin-page-title">{{ $t('admin.audit.title') }}</h1>
      <p class="admin-page-desc">{{ $t('admin.audit.intro') }}</p>
    </div>
    <section class="audit-card">
      <AdminAuditTable />
    </section>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'admin' })
const { t } = useI18n()
useSeoMeta({ title: () => t('admin.audit.title') })
</script>

<style scoped>
.admin-page-header { margin-bottom: var(--space-6); }
.admin-page-title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.admin-page-desc { font-size: var(--text-sm); color: var(--neutral-600); max-width: 70ch; }
.audit-card { background: var(--neutral-0); border: 1px solid var(--neutral-100); border-radius: var(--radius-xl); padding: var(--space-6); }
</style>
