<template>
  <section class="contact" :aria-label="title">
    <h3 class="contact__title">{{ title }}</h3>
    <dl class="contact__list">
      <div class="contact__row">
        <dt>{{ $t('mentoring.contact.email') }}</dt>
        <dd><a :href="`mailto:${contact.email}`">{{ contact.email }}</a></dd>
      </div>
      <div class="contact__row">
        <dt>{{ $t('mentoring.contact.whatsapp') }}</dt>
        <dd>
          <a v-if="whatsappLink" :href="whatsappLink" target="_blank" rel="noopener noreferrer">{{ contact.whatsapp }} <span class="sr-only">({{ $t('mentoring.contact.open_whatsapp') }})</span></a>
          <span v-else class="contact__none">{{ $t('mentoring.contact.none_whatsapp') }}</span>
        </dd>
      </div>
    </dl>
    <p class="contact__privacy">{{ $t('mentoring.contact.privacy') }}</p>
  </section>
</template>

<script setup lang="ts">
/** Coordonnées partagées une fois le mentorat accepté (cahier des charges §4.2), uniquement entre les deux personnes. */
const props = defineProps<{ title: string, contact: { email: string, whatsapp: string | null } }>()

// wa.me attend le numéro international sans « + », espaces ni tirets.
const whatsappLink = computed(() => {
  const digits = props.contact.whatsapp?.replace(/\D/g, '') ?? ''
  return digits.length >= 8 ? `https://wa.me/${digits}` : null
})
</script>

<style scoped>
.contact { margin-top: var(--space-4); padding: var(--space-4); border-radius: var(--radius-lg); background: var(--green-50); border: 1px solid var(--green-100); }
.contact__title { font-size: var(--text-sm); font-weight: 700; color: var(--green-800, var(--green-700)); margin-bottom: var(--space-2); }
.contact__list { display: grid; gap: var(--space-1); margin: 0; }
.contact__row { display: flex; gap: var(--space-3); font-size: var(--text-sm); flex-wrap: wrap; }
.contact__row dt { min-width: 80px; color: var(--neutral-600); }
.contact__row dd { margin: 0; word-break: break-all; }
.contact__row a { color: var(--green-700); font-weight: 600; text-decoration: underline; }
.contact__none { color: var(--neutral-500); }
.contact__privacy { margin-top: var(--space-2); font-size: 12px; color: var(--neutral-600); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
</style>
