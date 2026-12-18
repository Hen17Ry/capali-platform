<template>
  <MentoringMentorProfile :mentor-id="String(route.params.id)" back-path="/mentors" />
</template>

<script setup lang="ts">
const route = useRoute()
</script>
