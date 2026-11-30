<script setup lang="ts">
import { toast } from "vue-sonner";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Checkbox } from "~/components/ui/checkbox";
import {
  dockerService,
  type DockerCompose,
  type DockerDeployment,
} from "~/services/dockerService";

interface Props {
  logTask?: string;
  compose: DockerCompose;
}
const props = defineProps<Props>();
const { t } = useI18n();
const { canEdit } = useCan();

// Card-per-row list — same shape components/application/Deployments.vue
// uses. The compose-specific bits are: there's no commit_sha or
// image_ref to surface (compose stacks are multi-service, those are
// per-service), and the "verb" is always `docker compose up -d`
// rather than docker run. Everything else (status pill + dot, View
// Logs sheet, debounced refetch on WS event) is identical.

const deployments = ref<DockerDeployment[]>([]);
const isLoading = ref(true);
const isDeploying = ref(false);

// GitHub Actions live step timeline sheet (#87).
const stepsSheetOpen = ref(false);
const stepsDeploymentId = ref<string>("");
const openSteps = (d: DockerDeployment) => {
  stepsDeploymentId.value = d.id;
  stepsSheetOpen.value = true;
};

const fetchDeployments = async (silent = false) => {
  if (!silent) isLoading.value = true;
  try {
    const res = await dockerService.composes.listDeployments(
      props.compose.server_id,
      props.compose.project_id,
      props.compose.id,
    );
    deployments.value = res.data;
  } catch {
    if (!silent) toast.error(t("workload.deployments.loadFailed"));
  } finally {
    isLoading.value = false;
  }
};

const triggerDeploy = async () => {
  if (!canEdit.value || isDeploying.value) return;
  isDeploying.value = true;
  try {
    const res = await dockerService.composes.deploy(
      props.compose.server_id,
      props.compose.project_id,
      props.compose.id,
    );
    // Prepend so the user sees the row immediately; the WS event will
    // overwrite it with the canonical server copy.
    deployments.value = [res.data, ...deployments.value];
    toast.success(t("workload.deployments.started"));
  } catch (err: unknown) {
    const e = err as { data?: { message?: string } };
    toast.error(e.data?.message || t("workload.deployments.startFailed"));
  } finally {
    isDeploying.value = false;
  }
};

// Reload re-ups the stack WITHOUT a rebuild — reuses the on-host images
// and applies the current .env, so saved env changes take effect fast.
// Build-time changes still need Deploy. Reload is a lightweight,
// toast-only action: the backend records NO deployment row and streams
// NO build logs, so there's nothing to prepend to the history list —
// we just show a toast and let the WS status events drive the badge.
const isReloading = ref(false);
const triggerReload = async () => {
  if (!canEdit.value || isReloading.value || isDeploying.value) return;
  isReloading.value = true;
  try {
    await dockerService.composes.reload(
      props.compose.server_id,
      props.compose.project_id,
      props.compose.id,
    );
    toast.success(t("workload.deployments.reloadStarted"));
  } catch (err: unknown) {
    const e = err as { data?: { message?: string } };
    toast.error(e.data?.message || t("workload.deployments.reloadFailed"));
  } finally {
    isReloading.value = false;
  }
};

// WS sync — debounced terminal-refetch pattern application
// Deployments uses. Filter on compose_id so a sibling stack's
// lifecycle doesn't refresh ours.
const { user } = useAuth();
const teamId = computed(() => user.value?.current_team_id?.toString() || "");
const channel = computed(() => `team.${teamId.value}`);
let refetchTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleRefetch = () => {
  if (refetchTimer) clearTimeout(refetchTimer);
  refetchTimer = setTimeout(() => fetchDeployments(true), 300);
};
useChannelEvents(
  channel,
  [
    "docker.compose.deploying",
    "docker.compose.deployed",
    "docker.compose.failed",
    "docker.compose.updated",
  ],
  (data) => {
    if (data.compose_id !== props.compose.id) return;
    scheduleRefetch();
  },
);

// Row-level deployment lifecycle (same rationale as
// components/application/Deployments.vue): GHA-triggered deploys
// surface their progress on the per-deployment event stream
// (deployment.started / .finished / .failed), NOT on the
// docker.compose.* one. Subscribe to both so the row turns
// green / red without a manual refresh.
useDeploymentEvents(teamId, (data) => {
  if (
    data.compose_id !== props.compose.id &&
    !(data.target_type === "compose" && data.target_id === props.compose.id)
  ) {
    return;
  }
  scheduleRefetch();
});

// Status palette mirrors application Deployments.vue. The dot is what
// users actually scan for, so we pick saturated colors and reserve
// the animate-pulse for in-flight states.
const statusDotClass = (status: string): string => {
  switch (status) {
    case "pending":
      return "bg-yellow-500";
    case "building":
    case "deploying":
      return "bg-blue-500 animate-pulse";
    case "success":
      return "bg-green-500";
    case "failed":
      return "bg-red-500";
    case "cancelled":
      return "bg-zinc-500";
    default:
      return "bg-gray-500";
  }
};

const statusLabel = (status: string): string => {
  switch (status) {
    case "pending":
      return t("workload.status.pending");
    case "building":
      return t("workload.status.building");
    case "deploying":
      return t("workload.status.deploying");
    case "success":
      return t("workload.status.finished");
    case "failed":
      return t("workload.status.failed");
    case "cancelled":
      return t("workload.status.cancelled");
    default:
      return status;
  }
};

// In-progress = not yet in a terminal state (pending/building/deploying).
const isInProgress = (status: string): boolean =>
  status === "pending" || status === "building" || status === "deploying";

const hasActiveDeployment = computed(() =>
  deployments.value.some((d) => isInProgress(d.status)),
);

// A live, per-second "now" to tick the elapsed duration of an in-progress
// deployment. The shared useNow() ticks every 30s (too coarse for a running
// timer), so we run a dedicated 1s interval while a deploy is active.
const liveNow = ref(Date.now());
let elapsedTimer: ReturnType<typeof setInterval> | null = null;

const startElapsedTimer = () => {
  if (elapsedTimer || typeof window === "undefined") return;
  liveNow.value = Date.now();
  elapsedTimer = setInterval(() => {
    liveNow.value = Date.now();
  }, 1000);
};

const stopElapsedTimer = () => {
  if (elapsedTimer) {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
};

watch(
  hasActiveDeployment,
  (active) => {
    if (active) startElapsedTimer();
    else stopElapsedTimer();
  },
  { immediate: true },
);

onUnmounted(stopElapsedTimer);

// elapsedLabel formats how long an in-progress deployment has been running
// (e.g. "1m 23s"), recomputed every second via liveNow.
const elapsedLabel = (deployment: DockerDeployment): string => {
  if (!isInProgress(deployment.status)) return "";
  const start = new Date(
    deployment.created_at || deployment.started_at || "",
  ).getTime();
  if (Number.isNaN(start)) return "";
  const secs = Math.max(0, Math.floor((liveNow.value - start) / 1000));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0)
    return t("workload.duration.hms", { hours: h, minutes: m, seconds: s });
  if (m > 0) return t("workload.duration.ms", { minutes: m, seconds: s });
  return t("workload.duration.seconds", { seconds: s });
};

// Delete-deployment dialog state.
const deleteTarget = ref<DockerDeployment | null>(null);
const deleteOpen = ref(false);
const alsoDeleteGitHub = ref(false);
const deleting = ref(false);

const canRemoveFromGitHub = computed(
  () =>
    deleteTarget.value?.trigger_source === "github_actions" &&
    !!deleteTarget.value?.gha_run_url,
);

const openDelete = (d: DockerDeployment) => {
  if (!canEdit.value) return;
  deleteTarget.value = d;
  alsoDeleteGitHub.value = false;
  deleteOpen.value = true;
};

const confirmDelete = async () => {
  const d = deleteTarget.value;
  if (!canEdit.value || !d || deleting.value) return;
  deleting.value = true;
  try {
    await dockerService.composes.deleteDeployment(
      props.compose.server_id,
      props.compose.project_id,
      props.compose.id,
      d.id,
      canRemoveFromGitHub.value && alsoDeleteGitHub.value,
    );
    deployments.value = deployments.value.filter((x) => x.id !== d.id);
    toast.success(t("workload.deployments.deleted"));
    deleteOpen.value = false;
  } catch (err: unknown) {
    const e = err as { data?: { message?: string } };
    toast.error(e.data?.message || t("workload.deployments.deleteFailed"));
  } finally {
    deleting.value = false;
  }
};

// See components/application/Deployments.vue#failureSummary for the
// full rationale. Same helper, same `::LAUNCH::deploy_step::` marker
// parsing — keeps the two views consistent (a customer scanning an
// app row and a compose row gets the same shape of error chip).
type FailureSummary = { step: string; detail: string };
const failureSummary = (raw?: string | null): FailureSummary | null => {
  if (!raw) return null;
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;
  let step = "";
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^::LAUNCH::deploy_step::([a-z0-9_]+)/);
    if (m) {
      step = m[1].replace(/_/g, " ");
      break;
    }
  }
  const noise =
    /^(WARNING!|Configure a credential|See https?:\/\/|Login Succeeded|\+ |::LAUNCH::|\s*$)/i;
  let detail = "";
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!noise.test(lines[i])) {
      detail = lines[i];
      break;
    }
  }
  if (!detail) detail = lines[lines.length - 1];
  if (!step && !detail) return null;
  return { step, detail };
};

onMounted(fetchDeployments);
const selectedLog = computed(() =>
  props.logTask
    ? deployments.value.find((d) => d.task_id === props.logTask)
    : undefined,
);
</script>

<template>
  <SharedDeploymentInspector
    v-if="selectedLog"
    :key="selectedLog.id"
    :record="selectedLog"
    :server-id="compose.server_id"
    :subject="compose.name"
    :branch="
      typeof compose.source_config?.branch === 'string'
        ? compose.source_config.branch
        : undefined
    "
  />
  <div v-else>
    <div class="mb-4 flex items-start justify-between gap-4">
      <div>
        <h3 class="text-lg font-semibold">
          {{ t("workload.deployments.title") }}
        </h3>
        <p class="text-sm text-muted-foreground">
          <code class="font-mono text-xs">docker compose up -d</code>
          {{ t("workload.deployments.composeDescription") }}
        </p>
      </div>
      <div v-if="canEdit" class="flex items-center gap-2">
        <Button
          variant="outline"
          :disabled="isReloading || isDeploying"
          :title="t('workload.deployments.reloadHelp')"
          @click="triggerReload"
        >
          <Icon
            :name="isReloading ? 'lucide:loader-2' : 'lucide:refresh-cw'"
            :class="['mr-2 h-4 w-4', isReloading && 'animate-spin']"
          />
          {{ t("workload.actions.reload") }}
        </Button>
        <Button :disabled="isDeploying || isReloading" @click="triggerDeploy">
          <Icon
            v-if="isDeploying"
            name="lucide:loader-2"
            class="mr-2 h-4 w-4 animate-spin"
          />
          <Icon v-else name="lucide:rocket" class="mr-2 h-4 w-4" />
          {{ t("workload.deployments.deployNow") }}
        </Button>
      </div>
    </div>

    <div v-if="isLoading" class="flex items-center justify-center py-8">
      <Icon
        name="lucide:loader-2"
        class="h-6 w-6 animate-spin text-muted-foreground"
      />
    </div>

    <template v-else>
      <div
        v-if="deployments.length === 0"
        class="flex w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-card py-12"
      >
        <Icon name="lucide:rocket" class="h-8 w-8 text-muted-foreground" />
        <span class="text-base text-muted-foreground">{{
          t("workload.deployments.emptyTitle")
        }}</span>
        <p class="max-w-md px-4 text-center text-xs text-muted-foreground">
          {{ t("workload.deployments.composeEmptyDescription") }}
        </p>
      </div>

      <!--
        Card-per-row list. Same shape application Deployments.vue
        uses — left side is status + secondary info, right side is
        timestamp + actions. divide-y inside a bordered card so
        adjacent rows share a hairline divider.
      -->
      <div v-else class="rounded-lg border bg-card">
        <div
          v-for="d in deployments"
          :key="d.id"
          class="flex items-center justify-between gap-2 border-b p-4 last:border-b-0"
        >
          <div class="flex min-w-0 flex-col">
            <span
              class="flex items-center gap-2 font-medium capitalize text-foreground"
            >
              {{ statusLabel(d.status) }}
              <span
                :class="['size-2.5 rounded-full', statusDotClass(d.status)]"
              />
            </span>

            <!--
              Just a small step pill on failure — same treatment as
              components/application/Deployments.vue. The full
              transcript is one click away in View Logs.
            -->
            <span
              v-if="d.status === 'failed' && failureSummary(d.error)?.step"
              class="mt-0.5 inline-flex w-fit items-center rounded-full bg-red-500/10 px-1.5 py-0.5 font-mono text-xs text-red-600 dark:text-red-400"
              :title="d.error || ''"
            >
              {{
                t("workload.deployments.failedAt", {
                  step: failureSummary(d.error)?.step,
                })
              }}
            </span>
          </div>

          <div class="flex shrink-0 flex-col items-end gap-2">
            <div class="text-sm text-muted-foreground">
              <span
                v-if="isInProgress(d.status)"
                class="font-medium tabular-nums text-blue-600 dark:text-blue-400"
              >
                {{ elapsedLabel(d) }}
              </span>
              <SharedDateTooltip
                v-else
                :date="d.created_at || d.started_at || new Date().toISOString()"
              />
            </div>
            <div class="flex flex-row items-center gap-2">
              <Button
                v-if="d.trigger_source === 'github_actions'"
                variant="outline"
                size="sm"
                @click="openSteps(d)"
              >
                <Icon
                  name="simple-icons:githubactions"
                  class="mr-2 block size-4"
                />
                {{ t("workload.deployments.steps") }}
              </Button>
              <SiteDeploymentLogs
                v-if="d.task_id"
                :task-id="d.task_id"
                tab="subtab"
              />
              <Button
                v-if="canEdit"
                variant="ghost"
                size="sm"
                class="text-muted-foreground hover:text-destructive"
                :disabled="isInProgress(d.status)"
                :title="
                  isInProgress(d.status)
                    ? t('workload.deployments.cannotDeleteRunning')
                    : t('workload.deployments.deleteTitle')
                "
                @click="openDelete(d)"
              >
                <Icon name="lucide:trash-2" class="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Delete deployment confirmation -->
    <Dialog v-if="canEdit" v-model:open="deleteOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t("workload.deployments.deleteTitle") }}</DialogTitle>
          <DialogDescription>
            {{ t("workload.deployments.deleteDescription") }}
          </DialogDescription>
        </DialogHeader>
        <label
          v-if="canRemoveFromGitHub"
          class="flex items-start gap-3 rounded-md border p-3 text-sm"
        >
          <Checkbox v-model="alsoDeleteGitHub" class="mt-0.5" />
          <span>
            <span class="font-medium">{{
              t("workload.deployments.removeFromGitHub")
            }}</span>
            <span class="block text-muted-foreground">
              {{ t("workload.deployments.removeFromGitHubDescription") }}
            </span>
          </span>
        </label>
        <DialogFooter>
          <Button
            variant="outline"
            :disabled="deleting"
            @click="deleteOpen = false"
          >
            {{ t("workload.actions.cancel") }}
          </Button>
          <Button
            variant="destructive"
            :disabled="deleting"
            @click="confirmDelete"
          >
            <Icon
              v-if="deleting"
              name="lucide:loader-2"
              class="mr-2 size-4 animate-spin"
            />
            {{ t("workload.actions.delete") }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- GitHub Actions live step timeline (#87). -->
    <Sheet v-model:open="stepsSheetOpen">
      <SheetContent
        class="!inset-y-auto !top-16 !bottom-4 !right-3 !h-[calc(100vh-5rem)] w-full rounded-lg border sm:max-w-xl flex flex-col overflow-hidden outline-none"
      >
        <SheetHeader class="shrink-0">
          <SheetTitle>{{ t("workload.deployments.stepsTitle") }}</SheetTitle>
          <SheetDescription>
            {{ t("workload.deployments.stepsDescription") }}
          </SheetDescription>
        </SheetHeader>
        <div class="mt-4 flex flex-1 flex-col min-h-0 overflow-y-auto pr-1">
          <SharedGhaStepsTimeline
            v-if="stepsSheetOpen && stepsDeploymentId"
            kind="compose"
            :server-id="compose.server_id"
            :project-id="compose.project_id"
            :workload-id="compose.id"
            :deployment-id="stepsDeploymentId"
            :team-id="teamId"
          />
        </div>
      </SheetContent>
    </Sheet>
  </div>
</template>
