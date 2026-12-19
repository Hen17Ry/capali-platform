<template>
  <img v-if="src && !failed" :src="src" :alt="decorative ? '' : $t('account.avatar.photo_of', { name })" class="avatar" :style="sizeStyle" loading="lazy" @error="failed = true">
  <span v-else class="avatar avatar--initials" :style="[sizeStyle, colorStyle]" :role="decorative ? undefined : 'img'" :aria-label="decorative ? undefined : $t('account.avatar.initials_of', { name })" :aria-hidden="decorative ? 'true' : undefined">{{ initials }}</span>
</template>

<script setup lang="ts">
/**
 * Photo de profil, ou initiales sur une couleur stable (avatar par défaut, PD-09 : photo possible seulement après
 * confirmation de l'adresse email). `decorative` : le nom est déjà écrit à côté, l'image n'est pas annoncée.
 */
const props = withDefaults(defineProps<{ src?: string | null, name?: string | null, size?: number, decorative?: boolean }>(), {
  src: null,
  name: '',
  size: 40,
  decorative: false,
})

const failed = ref(false)
watch(() => props.src, () => { failed.value = false })

const initials = computed(() => {
  const words = (props.name ?? '').trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? [words[0]![0], words.at(-1)![0]] : [words[0]?.[0], words[0]?.[1]]
  return letters.filter(Boolean).join('').toUpperCase() || '?'
})

// Couleur dérivée du nom : la même personne garde la même couleur partout.
const PALETTE = ['#1B6B3A', '#2563EB', '#9333EA', '#C2410C', '#0F766E', '#B91C1C', '#4D7C0F', '#A16207']
const colorStyle = computed(() => {
  let hash = 0
  for (const char of props.name ?? '') hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return { background: PALETTE[hash % PALETTE.length] }
})
const sizeStyle = computed(() => ({ width: `${props.size}px`, height: `${props.size}px`, fontSize: `${Math.round(props.size * 0.4)}px` }))
</script>

<style scoped>
.avatar { display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
.avatar--initials { color: #fff; font-weight: 700; letter-spacing: 0.02em; user-select: none; }
</style>
