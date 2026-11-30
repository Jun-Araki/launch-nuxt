<script setup lang="ts">
import {
  dockerService,
  type DockerDatabase,
  type DockerCompose,
  type DockerDeployment,
  type DockerDomain,
} from "~/services/dockerService";
import { useLiveRefresh } from "~/composables/useLiveRefresh";

const props = defineProps<{
  logTask?: string;
  resource: DockerCompose | DockerDatabase;
}>();
const compose = computed(() =>
  "compose_source_type" in props.resource ? props.resource : null,
);
const db = computed(() => ("engine" in props.resource ? props.resource : null));
const { t, locale } = useI18n();
const records = ref<DockerDeployment[]>([]);
const domains = ref<DockerDomain[]>([]);
const loading = ref(true);
const failed = ref(false);
const refresh = useLiveRefresh(async () => {
  const resource = props.resource;
  const args = [resource.server_id, resource.project_id, resource.id] as const;
  const [history, routes] = await Promise.allSettled([
    (compose.value
      ? dockerService.composes
      : dockerService.databases
    ).listDeployments(...args),
    compose.value
      ? dockerService.composes.domains.list(...args)
      : Promise.resolve({ data: [] as DockerDomain[] }),
  ]);
  if (props.resource.id !== resource.id) return;
  if (history.status === "fulfilled") records.value = history.value.data;
  domains.value = routes.status === "fulfilled" ? routes.value.data : [];
  failed.value = history.status === "rejected";
  loading.value = false;
}, 100);
watch(
  () => props.resource.id,
  () => {
    records.value = [];
    domains.value = [];
    loading.value = true;
    failed.value = false;
    refresh();
  },
  { immediate: true },
);
watch(() => props.resource, refresh);
const { user } = useAuth();
const teamId = computed(() => user.value?.current_team_id?.toString() || "");
useDeploymentEvents(
  teamId,
  (data) => {
    if (
      (data.target_type === (db.value ? "database" : "compose") &&
        data.target_id === props.resource.id) ||
      data.compose_id === props.resource.id ||
      data.database_id === props.resource.id
    )
      refresh();
  },
  { onReconnect: refresh },
);
useChannelEvents(
  computed(() => "team." + teamId.value),
  [
    "docker.database.deployment.started",
    "docker.database.deployment.running",
    "docker.database.deployment.succeeded",
    "docker.database.deployment.failed",
  ],
  (data) => {
    if (
      db.value &&
      (data.database_id || data.target_id || data.id) === db.value.id
    )
      refresh();
  },
);
const repo = computed(() =>
  typeof compose.value?.source_config?.repo === "string"
    ? compose.value.source_config.repo
    : "",
);
const branch = computed(() =>
  typeof compose.value?.source_config?.branch === "string"
    ? compose.value.source_config.branch
    : "",
);
const https = computed(() =>
  domains.value.length
    ? {
        configured: domains.value.every((d) => d.https),
        label: t("workload.application.general.operational.httpsProtected", {
          count: domains.value.filter((d) => d.https).length,
        }),
      }
    : null,
);
const info = computed(() => {
  if (db.value)
    return [
      db.value.engine,
      db.value.engine_version,
      t("workload.status." + db.value.status, db.value.status),
    ].filter(Boolean);
  return [
    "Docker Compose",
    branch.value,
    t("workload.status." + props.resource.status, props.resource.status),
  ].filter(Boolean);
});
const ports: Record<string, number> = {
  postgres: 5432,
  mysql: 3306,
  mariadb: 3306,
  redis: 6379,
  mongo: 27017,
};
const details = computed(() => {
  if (db.value) {
    const d = db.value;
    return [
      { label: t("workload.fields.image"), value: d.image_tag || "—" },
      {
        label: t("workload.database.general.container"),
        value: d.container_name || "launch-db-" + d.name,
      },
      {
        label: t("workload.fields.internalPort"),
        value: String(ports[d.engine] || "—"),
      },
      {
        label: t("workload.database.general.externalPort"),
        value: String(
          d.external_port ?? t("workload.database.general.notExposed"),
        ),
      },
    ];
  }
  const c = compose.value!;
  const rows = [
    {
      label: t("workload.fields.source"),
      value:
        c.compose_source_type === "git"
          ? t("workload.sources.gitRepository")
          : t("workload.sources.inlineYaml"),
    },
    {
      label: t("workload.compose.general.stackName"),
      value: c.name,
      copy: c.name,
    },
    {
      label: t("workload.fields.lastDeployed"),
      value: c.last_deployed_at
        ? new Date(c.last_deployed_at).toLocaleString(locale.value)
        : t("workload.application.general.never"),
    },
  ];
  if (c.compose_source_type === "git") {
    rows.push({
      label: t("workload.compose.general.composeFile"),
      value: c.compose_file_path || "docker-compose.yml",
    });
    if (repo.value)
      rows.push({
        label: t("workload.fields.repository"),
        value: repo.value.replace(/:\/\/[^/@\s]+@/, "://").split(/[?#]/)[0]!,
        copy: repo.value,
      });
  }
  return rows;
});
const selectedLog = computed(() =>
  props.logTask
    ? records.value.find((d) => d.task_id === props.logTask)
    : undefined,
);
</script>
<template>
  <SharedDeploymentInspector
    v-if="selectedLog"
    :record="selectedLog"
    :server-id="resource.server_id"
    :subject="resource.name"
  />
  <div v-else class="space-y-5">
    <OverviewHeader
      :name="resource.name"
      :details="info"
      :repository="repo"
      :https="https"
    />
    <OverviewHistory
      :server-id="resource.server_id"
      :records="records"
      :loading="loading"
      :failed="failed"
      :database="!!db"
      :history-tab="compose ? 'subtab' : undefined"
      @refresh="refresh"
    />
    <OverviewDetails :rows="details" />
  </div>
</template>
