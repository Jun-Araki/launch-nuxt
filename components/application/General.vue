<script setup lang="ts">
import {
  dockerService,
  type DockerApplication,
  type DockerDeployment,
  type DockerDomain,
} from "~/services/dockerService";
import { useLiveRefresh } from "~/composables/useLiveRefresh";

interface Props {
  application: DockerApplication;
}
const props = defineProps<Props>();
const { t, locale } = useI18n();
const dateLocale = computed(() => (locale.value === "ja" ? "ja-JP" : "en-US"));

const deployments = ref<DockerDeployment[] | null>(null);
const domains = ref<DockerDomain[] | null>(null);
const isSummaryLoading = ref(true);

let requestId = 0;
const fetchOperationalSummary = async (silent = false) => {
  const request = ++requestId;
  if (!silent) {
    deployments.value = null;
    domains.value = null;
    isSummaryLoading.value = true;
  }
  const args = [
    props.application.server_id,
    props.application.project_id,
    props.application.id,
  ] as const;
  const [deploymentResult, domainResult] = await Promise.allSettled([
    dockerService.applications.listDeployments(...args),
    dockerService.applications.listDomains(...args),
  ]);

  if (request !== requestId) return;
  deployments.value =
    deploymentResult.status === "fulfilled"
      ? deploymentResult.value.data
      : null;
  domains.value =
    domainResult.status === "fulfilled" ? domainResult.value.data : null;
  isSummaryLoading.value = false;
};

const secureDomainCount = computed(
  () => domains.value?.filter((domain) => domain.https).length ?? 0,
);
const sourceCfg = computed(
  () => (props.application.source_config ?? {}) as Record<string, unknown>,
);
const imageRef = computed(() => sourceCfg.value.image as string | undefined);
const gitRepo = computed(() => sourceCfg.value.repo as string | undefined);
const gitBranch = computed(() => sourceCfg.value.branch as string | undefined);
const dockerfileContents = computed(
  () => sourceCfg.value.contents as string | undefined,
);

const buildConfig = computed(
  () => (props.application.build_config ?? {}) as Record<string, unknown>,
);
const dockerfilePath = computed(
  () => buildConfig.value.dockerfile_path as string | undefined,
);
const buildContext = computed(
  () => buildConfig.value.build_context as string | undefined,
);

const sourceLabel = computed(() => {
  switch (props.application.source_type) {
    case "image":
      return t("workload.sources.dockerImage");
    case "git":
      return t("workload.sources.gitRepository");
    case "dockerfile":
      return t("workload.sources.dockerfile");
    default:
      return props.application.source_type;
  }
});
const buildLocationLabel = computed(() =>
  props.application.build_location === "github_actions"
    ? t("workload.githubActions.title")
    : t("workload.application.general.onServer"),
);

const formatDate = (iso?: string | null) => {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(dateLocale.value);
};
const titleCase = (value?: string | null) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : value;

const buildValue = computed(() => {
  if (props.application.source_type === "image")
    return t("workload.application.general.prebuiltImage");
  return (
    titleCase(props.application.build_type) ||
    t("workload.application.general.autoDetect")
  );
});

const redactRepository = (value: string) => {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/token|key|secret|password|credential/i.test(key)) {
        url.searchParams.set(key, "[redacted]");
      }
    }
    return url.toString();
  } catch {
    return value.replace(/:\/\/[^/@\s]+@/, "://");
  }
};

const details = computed(() => {
  const rows: {
    label: string;
    value: string;
    mono?: boolean;
    copy?: string;
  }[] = [
    { label: t("workload.fields.source"), value: sourceLabel.value },
    { label: t("workload.fields.build"), value: buildValue.value },
    {
      label: t("workload.application.general.buildRuns"),
      value: buildLocationLabel.value,
    },
    {
      label: t("workload.fields.internalPort"),
      value: String(props.application.internal_port ?? "—"),
      mono: true,
    },
  ];
  if (props.application.source_type === "image" && imageRef.value) {
    rows.push({
      label: t("workload.fields.image"),
      value: imageRef.value,
      mono: true,
      copy: imageRef.value,
    });
  }
  if (props.application.source_type === "git") {
    if (gitRepo.value) {
      rows.push({
        label: t("workload.fields.repository"),
        value: redactRepository(gitRepo.value),
        mono: true,
        copy: gitRepo.value,
      });
    }
    if (gitBranch.value) {
      rows.push({
        label: t("workload.fields.branch"),
        value: gitBranch.value,
        mono: true,
      });
    }
  }
  if (dockerfilePath.value) {
    rows.push({
      label: t("workload.fields.dockerfilePath"),
      value: dockerfilePath.value,
      mono: true,
    });
  }
  if (buildContext.value) {
    rows.push({
      label: t("workload.fields.buildContext"),
      value: buildContext.value,
      mono: true,
    });
  }
  if (props.application.container_name) {
    rows.push({
      label: t("workload.application.general.operational.container"),
      value: props.application.container_name,
      mono: true,
      copy: props.application.container_name,
    });
  }
  if (props.application.container_id) {
    rows.push({
      label: t("workload.fields.containerId"),
      value: props.application.container_id,
      mono: true,
      copy: props.application.container_id,
    });
  }
  rows.push({
    label: t("workload.fields.created"),
    value: formatDate(props.application.created_at),
  });
  return rows;
});

const { user } = useAuth();
const teamId = computed(() => user.value?.current_team_id?.toString() || "");
const scheduleSummaryRefetch = useLiveRefresh(
  () => fetchOperationalSummary(true),
  350,
);
const eventBelongsToApplication = (data: Record<string, unknown>) =>
  data.application_id === props.application.id ||
  (data.target_type === "application" &&
    data.target_id === props.application.id);

useDockerApplicationEvents(
  teamId,
  (data) => {
    if (eventBelongsToApplication(data)) scheduleSummaryRefetch();
  },
  { onReconnect: scheduleSummaryRefetch },
);
useDeploymentEvents(
  teamId,
  (data) => {
    if (eventBelongsToApplication(data)) scheduleSummaryRefetch();
  },
  { onReconnect: scheduleSummaryRefetch },
);

onMounted(fetchOperationalSummary);
watch(
  () => props.application.id,
  (current, previous) => {
    if (previous && current !== previous) void fetchOperationalSummary();
  },
);
onUnmounted(() => {
  requestId++;
});
</script>

<template>
  <div class="space-y-5">
    <OverviewHeader
      :name="application.name"
      :details="
        ['Docker', sourceLabel, gitBranch].filter((v): v is string => !!v)
      "
      :repository="gitRepo"
      :https="
        domains?.length
          ? {
              configured: secureDomainCount === domains.length,
              label: t(
                'workload.application.general.operational.httpsProtected',
                { count: secureDomainCount },
              ),
            }
          : null
      "
    />
    <OverviewHistory
      :server-id="application.server_id"
      :records="deployments || []"
      :loading="isSummaryLoading"
      :failed="!isSummaryLoading && deployments === null"
      history-tab="subtab"
      @refresh="scheduleSummaryRefetch"
    />
    <OverviewDetails :rows="details" />
    <section
      v-if="application.source_type === 'dockerfile' && dockerfileContents"
      class="space-y-3"
    >
      <div>
        <h4 class="text-sm font-semibold">
          {{ t("workload.sources.dockerfile") }}
        </h4>
        <p class="text-[13px] text-muted-foreground">
          {{
            t("workload.application.general.operational.dockerfileSnapshotHelp")
          }}
        </p>
      </div>
      <pre
        class="max-h-72 overflow-auto border-y bg-muted/20 p-4 font-mono text-[13px] leading-relaxed"
        >{{ dockerfileContents }}</pre
      >
    </section>
  </div>
</template>
