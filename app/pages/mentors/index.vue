<template>
  <MentoringMentorDirectory hero base-path="/mentors" />
</template>

<script setup lang="ts">
const { t } = useI18n()
useSeoMeta({
  title: () => t('mentoring.directory.title'),
  description: () => t('mentoring.directory.seo_description'),
})
</script>
