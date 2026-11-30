<script setup lang="ts">
import { Button } from "~/components/ui/button";
import type { Server } from "~/types";
import {
  dockerService,
  type DockerHostContainer,
} from "~/services/dockerService";

interface Props {
  server: Server;
}

const props = defineProps<Props>();
const { t } = useI18n();

const isDocker = computed(() => props.server.type.toLowerCase() === "docker");
const containers = ref<DockerHostContainer[] | null>(null);
const containersLoading = ref(false);
const containersError = ref(false);
let containerRefreshTimer: ReturnType<typeof setInterval> | null = null;

const fetchContainerHealth = async () => {
  if (!isDocker.value || !props.server.connected || containersLoading.value)
    return;
  containersLoading.value = true;
  containersError.value = false;
  try {
    const response = await dockerService.host.containers(props.server.id);
    containers.value = response.data;
  } catch {
    containersError.value = true;
  } finally {
    containersLoading.value = false;
  }
};

const {
  metrics,
  history,
  systemInfo,
  error,
  connectionStatus,
  connect,
  disconnect,
} = useMetricsStream(props.server.id);

const freshSample = ref(false);
watch(connectionStatus, (status) => {
  if (status !== "connected") freshSample.value = false;
});
watch(
  () => history.value.at(-1),
  (sample) => {
    freshSample.value = !!sample && connectionStatus.value === "connected";
  },
);
const live = computed(
  () =>
    props.server.connected &&
    connectionStatus.value === "connected" &&
    !error.value &&
    freshSample.value,
);
const statusMessage = computed(() => {
  if (!props.server.connected) return t("server.metrics.serverDisconnected");
  if (error.value) return error.value;
  if (connectionStatus.value === "disconnected")
    return t("server.metrics.streamDisconnected");
  return connectionStatus.value === "connected"
    ? t("server.metrics.operational.collectingMessage")
    : t("server.metrics.connecting");
});
watch(
  () => props.server.connected,
  (connected) => {
    if (connected) {
      connect();
      void fetchContainerHealth();
    } else disconnect();
  },
);
const handleReconnect = () => {
  disconnect();
  connect();
  void fetchContainerHealth();
};

onMounted(() => {
  if (props.server.connected) connect();
  void fetchContainerHealth();
  if (isDocker.value) {
    containerRefreshTimer = setInterval(() => {
      void fetchContainerHealth();
    }, 30_000);
  }
});

onUnmounted(() => {
  disconnect();
  if (containerRefreshTimer) clearInterval(containerRefreshTimer);
});
</script>

<template>
  <div class="space-y-5">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">
          {{ t("server.metrics.title") }}
        </h1>
        <p class="mt-1 text-sm text-muted-foreground">{{ server.name }}</p>
      </div>
      <span
        v-if="live"
        class="inline-flex items-center gap-2 text-sm text-muted-foreground"
      >
        <span class="size-2 rounded-full bg-emerald-500" />{{
          t("server.metrics.live")
        }}
      </span>
    </header>
    <div
      v-if="!live"
      role="status"
      class="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/20 px-4 py-3 text-sm"
    >
      <Icon
        :name="
          error || !server.connected || connectionStatus === 'disconnected'
            ? 'lucide:wifi-off'
            : 'lucide:activity'
        "
        class="size-4 shrink-0 text-muted-foreground"
      />
      <span class="min-w-0 flex-1">{{ statusMessage }}</span>
      <Button
        v-if="
          server.connected && (error || connectionStatus === 'disconnected')
        "
        variant="outline"
        size="sm"
        @click="handleReconnect"
        >{{ t("server.metrics.reconnect") }}</Button
      >
    </div>
    <template v-if="metrics">
      <ServerMetricsResourceHistory
        :history="history"
        :cores="systemInfo?.cpu_cores || Number(server.cpu_cores)"
      />
      <div
        class="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
      >
        <ServerMetricsProcessesCard :processes="metrics.processes" />
        <ServerMetricsNetworkCard
          :network="metrics.network"
          :history="history"
        />
      </div>
      <ServerMetricsContainerHealth
        v-if="isDocker"
        :containers="containers"
        :containers-loading="containersLoading"
        :containers-error="containersError"
      />
    </template>
    <ServerMetricsSystemInfoCard v-if="systemInfo" :system-info="systemInfo" />
  </div>
</template>
