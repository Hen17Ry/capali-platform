<template>
  <AdminResourceForm :resource-id="String(route.params.id)" />
</template>

<script setup lang="ts">
/** Modification d'une ressource : même formulaire que la création (components/admin/ResourceForm.vue). */
definePageMeta({ layout: 'admin' })
const route = useRoute()
</script>
