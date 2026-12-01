<script setup lang="ts">
import type { DockerDatabase } from "~/services/dockerService";
defineProps<{ database: DockerDatabase }>();
</script>

<template>
  <DockerResourceOverview
    :key="database.id"
    :resource="database"
    :log-task="
      typeof $route.query.run === 'string' ? $route.query.run : undefined
    "
  />
</template>
