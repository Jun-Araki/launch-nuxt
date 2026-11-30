<script setup lang="ts">
import { Button } from "~/components/ui/button";

const props = withDefaults(
  defineProps<{
    taskId: string;
    tab?: "tab" | "subtab" | "general";
    live?: boolean;
  }>(),
  { tab: "tab" },
);
const { t } = useI18n();
const target = computed(() => ({
  query:
    props.tab === "general"
      ? { run: props.taskId }
      : { [props.tab]: "deployments", run: props.taskId },
}));
</script>
<template>
  <Button as-child variant="outline" size="sm"
    ><NuxtLink :to="target">
      <Icon :name="live ? 'lucide:terminal' : 'lucide:scroll-text'" />{{
        t(live ? "site.deploymentLogs.live" : "site.deploymentLogs.view")
      }}
    </NuxtLink></Button
  >
</template>
