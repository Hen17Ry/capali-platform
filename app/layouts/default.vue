<template>
  <div class="default-layout">
    <a href="#contenu" class="skip-link">{{ $t('common.skip_to_content') }}</a>
    <!-- Sur l'accueil, la barre est transparente au-dessus de la photo ; ailleurs, elle est pleine et décale le contenu. -->
    <UiTheNavbar :overlay="isHome" />
    <main id="contenu" class="default-layout__main" :class="{ 'default-layout__main--offset': !isHome }" tabindex="-1">
      <slot />
    </main>
    <LazyUiTheFooter />
  </div>
</template>

<script setup lang="ts">
const route = useRoute()
// Accueil dans les deux langues (/ et /en).
const isHome = computed(() => route.path === '/' || route.path === '/en' || route.path === '/en/')
</script>

<style scoped>
.default-layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.default-layout__main {
  flex: 1;
}

.default-layout__main:focus {
  outline: none;
}

.default-layout__main--offset {
  padding-top: var(--navbar-height);
}
</style>
