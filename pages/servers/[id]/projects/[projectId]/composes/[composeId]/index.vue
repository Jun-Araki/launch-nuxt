<script setup lang="ts">
import { toast } from "vue-sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { dockerService, type DockerCompose } from "~/services/dockerService";
import type { Server } from "~/types";

definePageMeta({
  layout: "default",
  middleware: ["auth"],
});

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const serverId = computed(() => route.params.id as string);
const projectId = computed(() => route.params.projectId as string);
const composeId = computed(() => route.params.composeId as string);

const compose = ref<DockerCompose | null>(null);
const isLoading = ref(true);
const isDeploying = ref(false);

// Compose subtabs mirror the application's where the concept maps
// 1:1 at the stack level. Per-service tabs (Domains, Redirects,
// Schedulers) are deliberately skipped — the YAML owns those, and
// surfacing a service picker for each of them is its own slice.
// Logs gets a service picker inside the component since every
// compose stack has multiple containers.
//
// Volumes is included — the same polymorphic mounts table that
// backs application volumes is reused for compose. file-type rows
// get materialized to `${STACK_DIR}/files/` before deploy;
// bind/volume rows are tracking-only (operator wires them into YAML).
// `gha` only renders for github_actions-backed stacks — see
// pages/.../applications/[applicationId]/index.vue for the same
// pattern. Hidden for server-built stacks to keep the chrome clean.
const SUBTAB_DEFINITIONS = [
  { value: "general", labelKey: "general", icon: "lucide:info" },
  { value: "deployments", labelKey: "deployments", icon: "lucide:git-branch" },
  { value: "environment", labelKey: "environment", icon: "lucide:key" },
  { value: "domains", labelKey: "domains", icon: "lucide:globe" },
  { value: "volumes", labelKey: "volumes", icon: "lucide:hard-drive" },
  { value: "gha", labelKey: "githubActions", icon: "simple-icons:github" },
  { value: "logs", labelKey: "logs", icon: "lucide:scroll" },
  {
    value: "advanced",
    labelKey: "advanced",
    icon: "lucide:sliders-horizontal",
  },
] as const;
type SubTabId = (typeof SUBTAB_DEFINITIONS)[number]["value"];
const SUBTABS = computed(() =>
  SUBTAB_DEFINITIONS.map(({ labelKey, ...subtab }) => ({
    ...subtab,
    label: t(`server.workloadTabs.${labelKey}`),
  })),
);

// Kept for parity with the application/database detail pages — every
// subtab in the SUBTABS list is "ready" here because unready ones
// don't appear at all.
const READY_SUBTABS: Record<string, boolean> = {
  general: true,
  deployments: true,
  environment: true,
  domains: true,
  volumes: true,
  gha: true,
  logs: true,
  advanced: true,
};

// Read straight from the URL — navbar subtab links are the source of
// truth. setSubTab updates the URL; the computed reacts.
const validIds = SUBTAB_DEFINITIONS.map((s) => s.value);
const subTab = computed<SubTabId>(() => {
  const q = route.query.subtab as string | undefined;
  return q && (validIds as readonly string[]).includes(q)
    ? (q as SubTabId)
    : "general";
});
const setSubTab = (v: SubTabId) => {
  router.replace({ query: { ...route.query, subtab: v } });
};

let resourceRequest = 0;
onScopeDispose(() => {
  resourceRequest++;
});
const fetchCompose = async (silent = false) => {
  const request = ++resourceRequest;
  if (!silent) isLoading.value = true;
  try {
    const res = await dockerService.composes.get(
      serverId.value,
      projectId.value,
      composeId.value,
    );
    if (request !== resourceRequest) return;
    compose.value = res.data;
    useHead({ title: compose.value.name });
  } catch (error: unknown) {
    if (request !== resourceRequest) return;
    const status =
      (error as { status?: number; statusCode?: number }).status ||
      (error as { statusCode?: number }).statusCode;
    if (silent && status !== 404) return;
    toast.error(t("server.workload.composeNotFound"));
    navigateTo(
      `/servers/${serverId.value}/projects/${projectId.value}?tab=compose`,
    );
  } finally {
    if (request === resourceRequest) isLoading.value = false;
  }
};

const quickDeploy = async () => {
  if (!compose.value) return;
  isDeploying.value = true;
  try {
    await dockerService.composes.deploy(
      compose.value.server_id,
      compose.value.project_id,
      compose.value.id,
    );
    setSubTab("deployments");
    toast.success(t("server.workload.deploymentStarted"));
  } catch (err: unknown) {
    const e = err as { data?: { message?: string } };
    toast.error(e.data?.message || t("server.workload.deploymentStartFailed"));
  } finally {
    isDeploying.value = false;
  }
};

onMounted(fetchCompose);

// Server fetch + Terminal mount — see databases/[databaseId]/index.vue
// for the same pattern. Required so the navbar's Terminal button has
// somewhere to render the bottom pane.
const server = ref<Server | null>(null);
const isTerminalOpen = useState("serverTerminalOpen", () => false);

// Bound to the navbar's "View YAML" Actions dropdown item. The
// dialog markup lives here so it has access to the already-loaded
// `compose.raw_yaml` without a second fetch — the navbar just flips
// this flag to open / close.
const composeYamlDialogOpen = useState<boolean>(
  "composeYamlDialogOpen",
  () => false,
);
// Belt-and-braces: ensure the flag is reset on page enter so a
// stale `true` from a previous visit doesn't pop the dialog
// immediately.
onMounted(() => {
  composeYamlDialogOpen.value = false;
});
const loadServer = async () => {
  try {
    const res = await $api<{ data: Server }>(`/servers/${serverId.value}`);
    server.value = res.data;
  } catch {
    server.value = null;
  }
};
onMounted(loadServer);

const statusBadge = computed(() => {
  if (!compose.value) return "";
  switch (compose.value.status) {
    case "running":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
    case "building":
    case "idle":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400";
    case "failed":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-400";
    case "stopped":
      return "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300";
    default:
      return "bg-muted text-muted-foreground";
  }
});
const { user } = useAuth();
const teamId = computed(() => user.value?.current_team_id?.toString() || "");
const refreshCompose = useLiveRefresh(() => fetchCompose(true));
useDockerComposeEvents(
  teamId,
  (data, event) => {
    if (data.server_id && data.server_id !== serverId.value) return;
    if (data.project_id && data.project_id !== projectId.value) return;
    if ((data.compose_id || data.id) !== composeId.value) return;
    if (event === "docker.compose.deleted") {
      navigateTo(
        `/servers/${serverId.value}/projects/${projectId.value}?tab=compose`,
      );
      return;
    }
    refreshCompose();
  },
  { onReconnect: refreshCompose },
);
</script>

<template>
  <div class="space-y-6 pb-10">
    <!--
      No on-page header — name + status are in the navbar breadcrumb.
      Deploy button lives on the Deployments subtab.
    -->

    <!-- Content body waits on `compose` so children don't get null. -->
    <div
      v-if="!compose"
      class="flex items-center justify-center rounded-lg border border-dashed py-16"
    >
      <Icon
        name="lucide:loader-2"
        class="h-6 w-6 animate-spin text-muted-foreground"
      />
    </div>

    <!--
      General is read-only (info-card grid) — rename + danger zone
      moved to Advanced, so no @updated emit is needed here. Mirrors
      application + database General which take the same shape.
    -->
    <ComposeGeneral v-else-if="subTab === 'general'" :compose="compose" />

    <ComposeDeployments
      :log-task="
        typeof route.query.run === 'string' ? route.query.run : undefined
      "
      v-else-if="subTab === 'deployments'"
      :compose="compose"
    />

    <ComposeEnvironment
      v-else-if="subTab === 'environment'"
      :compose="compose"
    />

    <ComposeDomains v-else-if="subTab === 'domains'" :compose="compose" />

    <ComposeVolumes v-else-if="subTab === 'volumes'" :compose="compose" />

    <ComposeGHA
      v-else-if="subTab === 'gha'"
      :compose="compose"
      @updated="fetchCompose"
    />

    <ComposeLogs v-else-if="subTab === 'logs'" :compose="compose" />

    <ComposeAdvanced
      v-else-if="subTab === 'advanced'"
      :compose="compose"
      @updated="fetchCompose"
      @deleted="
        navigateTo(`/servers/${serverId}/projects/${projectId}?tab=compose`)
      "
    />

    <ServerDockerComingSoon
      v-else-if="!READY_SUBTABS[subTab]"
      :title="SUBTABS.find((s) => s.value === subTab)?.label ?? subTab"
      :description="t('server.workload.composeComingSoon')"
      :icon="SUBTABS.find((s) => s.value === subTab)?.icon ?? 'lucide:hammer'"
    />

    <!-- Bottom Terminal pane — opens via the navbar's Terminal button. -->
    <ServerTerminalBottom
      v-if="server && server.connected"
      :server="server"
      :is-open="isTerminalOpen"
      @close="isTerminalOpen = false"
    />

    <!--
      docker-compose.yml viewer. Triggered from the navbar's Actions
      dropdown via the shared `composeYamlDialogOpen` useState flag.
      Only meaningful for raw_yaml-source stacks — git-source stacks
      pull the YAML at deploy time, there's nothing to show here. We
      reuse the SharedCodeEditor for the YAML body so syntax highlight
      + line numbers work, locked to read-only via :disabled.
    -->
    <Dialog v-model:open="composeYamlDialogOpen">
      <DialogContent class="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>docker-compose.yml</DialogTitle>
          <DialogDescription>
            {{ t("server.workload.yamlDescription") }}
          </DialogDescription>
        </DialogHeader>
        <div
          v-if="
            compose?.compose_source_type === 'raw_yaml' && compose?.raw_yaml
          "
        >
          <SharedCodeEditor
            :model-value="compose.raw_yaml"
            language="yaml"
            class="h-96 rounded-md border"
            :line-numbers="true"
            :disabled="true"
          />
        </div>
        <div
          v-else
          class="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground"
        >
          {{ t("server.workload.gitYamlBefore") }}
          <code class="font-mono">docker-compose.yml</code>
          {{ t("server.workload.gitYamlAfter") }}
        </div>
      </DialogContent>
    </Dialog>
  </div>
</template>
