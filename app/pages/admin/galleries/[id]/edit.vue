<template>
  <AdminGalleryForm :gallery-id="String(route.params.id)" />
</template>

<script setup lang="ts">
/** Modification d'une galerie : même formulaire que la création (components/admin/GalleryForm.vue). */
definePageMeta({ layout: 'admin' })
const route = useRoute()
</script>
