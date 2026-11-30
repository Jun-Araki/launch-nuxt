<script setup lang="ts">
import type { DockerDatabase } from "~/services/dockerService";
defineProps<{ database: DockerDatabase }>();
</script>

<template>
  <DockerResourceOverview :key="database.id" :resource="database" />
</template>
