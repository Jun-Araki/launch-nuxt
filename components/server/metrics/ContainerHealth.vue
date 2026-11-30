<script setup lang="ts">
import type { DockerHostContainer } from "~/services/dockerService";
import { getContainerHealthSummary } from "~/utils/operationalInsights";

const props = defineProps<{
  containers: DockerHostContainer[] | null;
  containersLoading: boolean;
  containersError: boolean;
}>();
const { t } = useI18n();
const containerHealth = computed(() =>
  getContainerHealthSummary(props.containers ?? []),
);
const containerStatusLabel = (status: string) =>
  t(`workload.status.${status.toLowerCase()}`, status);
</script>

<template>
  <section class="overflow-hidden rounded-lg border border-border bg-card">
    <div class="flex items-center justify-between gap-4 px-4 py-3">
      <div>
        <h2 class="text-sm font-semibold">
          {{ t("server.metrics.operational.dockerTitle") }}
        </h2>
        <p class="text-xs text-muted-foreground">
          {{ t("server.metrics.operational.dockerDescription") }}
        </p>
      </div>
      <NuxtLink
        :to="{ query: { tab: 'containers' } }"
        class="shrink-0 text-xs font-medium text-primary hover:underline"
      >
        {{ t("server.metrics.operational.viewContainers") }}
      </NuxtLink>
    </div>

    <div
      v-if="containersLoading && containers === null"
      class="flex items-center gap-2 border-t px-4 py-4 text-xs text-muted-foreground"
    >
      <Icon name="lucide:loader-2" class="h-3.5 w-3.5 animate-spin" />
      {{ t("server.metrics.operational.readingContainers") }}
    </div>
    <div
      v-else-if="containersError || containers === null"
      class="border-t px-4 py-4 text-xs text-muted-foreground"
    >
      {{ t("server.metrics.operational.containersUnavailable") }}
    </div>
    <div v-else class="grid border-t lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div class="grid grid-cols-3 divide-x border-b lg:border-b-0 lg:border-r">
        <div class="px-3 py-3 text-center">
          <p class="text-lg font-semibold tabular-nums">
            {{ containerHealth.workloadRunning }}
          </p>
          <p class="text-[11px] text-muted-foreground">
            {{ t("server.metrics.operational.running") }}
          </p>
        </div>
        <div class="px-3 py-3 text-center">
          <p
            class="text-lg font-semibold tabular-nums"
            :class="
              containerHealth.workloadAttention > 0
                ? 'text-rose-700 dark:text-rose-400'
                : ''
            "
          >
            {{ containerHealth.workloadAttention }}
          </p>
          <p class="text-[11px] text-muted-foreground">
            {{ t("server.metrics.operational.attentionCount") }}
          </p>
        </div>
        <div class="px-3 py-3 text-center">
          <p class="text-lg font-semibold tabular-nums">
            {{ containerHealth.systemTotal }}
          </p>
          <p class="text-[11px] text-muted-foreground">
            {{ t("server.metrics.operational.system") }}
          </p>
        </div>
      </div>

      <div class="min-w-0">
        <div
          v-if="containerHealth.attention.length === 0"
          class="flex h-full items-center px-4 py-4 text-xs text-muted-foreground"
        >
          {{
            containerHealth.workloadTotal === 0
              ? t("server.metrics.noWorkloads")
              : t("server.metrics.operational.allRunning", {
                  count: containerHealth.workloadTotal,
                })
          }}
        </div>
        <div v-else class="divide-y">
          <div
            v-for="container in containerHealth.attention.slice(0, 4)"
            :key="container.ID"
            class="flex items-center justify-between gap-4 px-4 py-2.5"
          >
            <div class="min-w-0">
              <p class="truncate font-mono text-xs font-medium">
                {{ container.Names }}
              </p>
              <p class="truncate text-[11px] text-muted-foreground">
                {{ container.Image }}
              </p>
            </div>
            <DockerStatusIndicator
              :status="container.State"
              :label="containerStatusLabel(container.State)"
              class="shrink-0"
            />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
