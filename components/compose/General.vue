<script setup lang="ts">
import type { DockerCompose } from "~/services/dockerService";
defineProps<{ compose: DockerCompose }>();
</script>

<template>
  <DockerResourceOverview :key="compose.id" :resource="compose" />
</template>
