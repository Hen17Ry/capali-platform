<template>
  <AdminEventForm :event-id="String(route.params.id)" />
</template>

<script setup lang="ts">
/** Modification d'un événement : même formulaire que la création (components/admin/EventForm.vue). */
definePageMeta({ layout: 'admin' })
const route = useRoute()
</script>
