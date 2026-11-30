<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import LaravelFeatures from "~/components/site/LaravelFeatures.vue";

import {
  useSiteQueueEvents,
  useSiteRuntimeResourceEvents,
} from "~/composables/useChannelEvents";
import { useLiveRefresh } from "~/composables/useLiveRefresh";
import type { LaravelResourceTab, Site } from "~/types";

import {
  laravelWorkerFeature,
  siteQueueStatus,
  type SiteQueueHealth,
} from "~/utils/siteQueueStatus";

const props = defineProps<{ serverId: string; site: Site }>();
const emit = defineEmits<{
  updated: [];
}>();
const { t } = useI18n();

interface Worker extends SiteQueueHealth {
  command: string;
  queue: string;
  queue_connection: string;
}

const queues = ref<Worker[] | null>(null);
const queueReadFailed = ref(false);
const queueEndpoint = computed(
  () => `/servers/${props.serverId}/sites/${props.site.id}/queues`,
);
const manualResources = computed(() => {
  if (props.site.manual_feature_resources)
    return props.site.manual_feature_resources;
  const resources: Record<string, LaravelResourceTab> = {};
  for (const queue of queues.value ?? []) {
    const feature = laravelWorkerFeature(queue.command);
    if (feature) resources[feature] = "queues";
  }
  return resources;
});
const externalQueue = computed(
  () => manualResources.value.queue === "daemons" && !queueStates.value.length,
);
const queueStates = computed(() =>
  (queues.value ?? [])
    .filter((queue) => laravelWorkerFeature(queue.command) === "queue")
    .map((queue) => ({
      queue,
      status: siteQueueStatus(queue, Boolean(props.site.installed_at)),
    })),
);
const attention = computed(() =>
  queueStates.value.filter(({ status }) =>
    ["stopped", "failed", "installationFailed"].includes(status),
  ),
);
const runningCount = computed(
  () => queueStates.value.filter(({ status }) => status === "running").length,
);
const startingCount = computed(
  () =>
    queueStates.value.filter(
      ({ status }) => status === "starting" || status === "installing",
    ).length,
);
const stoppedCount = computed(
  () => attention.value.filter(({ status }) => status === "stopped").length,
);
const failedCount = computed(() => attention.value.length - stoppedCount.value);
const readQueues = useLiveRefresh(async () => {
  const endpoint = queueEndpoint.value;
  try {
    const { data } = await $api<{ data: Worker[] }>(endpoint);
    if (queueEndpoint.value !== endpoint) return;
    queues.value = data;
    queueReadFailed.value = false;
  } catch {
    if (queueEndpoint.value !== endpoint) return;
    queueReadFailed.value = true;
  }
});
watch(
  queueEndpoint,
  () => {
    queues.value = null;
    queueReadFailed.value = false;
    readQueues();
  },
  { immediate: true },
);
watch(() => props.site.queue_count, readQueues);
const { user } = useAuth();
const teamId = computed(() => user.value?.current_team_id?.toString() || "");
useSiteQueueEvents(
  teamId,
  (data, event) => {
    if (data.site_id !== props.site.id) return;
    readQueues();
    if (
      ["queue.created", "queue.uninstalled", "queue.installed"].includes(event)
    )
      emit("updated");
  },
  { onReconnect: readQueues },
);
useSiteRuntimeResourceEvents(teamId, (data) => {
  if (data.server_id === props.serverId) emit("updated");
});
const { pause, resume } = useIntervalFn(readQueues, 3000, { immediate: false });
watch(startingCount, (count) => (count ? resume() : pause()));

const queueSummary = computed(() => {
  if (externalQueue.value) return "";
  if (queueReadFailed.value)
    return t("site.laravelOperations.queueStatusUnavailable");
  if (!queues.value) return t("site.laravelOperations.checkingQueues");
  const counts = [
    [stoppedCount.value, "stoppedCount"],
    [failedCount.value, "failedCount"],
    [startingCount.value, "startingCount"],
    [runningCount.value, "runningCount"],
  ] as const;
  return (
    counts
      .filter(([count]) => count > 0)
      .map(([count, key]) => t("site.laravelOperations." + key, { count }))
      .join(" · ") ||
    (queueStates.value.length ? t("site.status.awaitingDeployment") : "")
  );
});
</script>
<template>
  <LaravelFeatures
    :server-id="serverId"
    :site="site"
    :manual-resources="manualResources"
    @updated="emit('updated')"
  >
    <template #queue-status>
      <span
        v-if="queueSummary"
        role="status"
        :class="attention.length > 0 && 'text-amber-700 dark:text-amber-300'"
        >{{ queueSummary }}</span
      >
    </template>
  </LaravelFeatures>
</template>
