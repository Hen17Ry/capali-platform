<template>
  <MentoringMentorProfile :mentor-id="String(route.params.id)" back-path="/dashboard/mentors" embedded />
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', titleKey: 'mentoring.profile.seo_default' })
const route = useRoute()
</script>
