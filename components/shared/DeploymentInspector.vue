<script setup lang="ts">
import { deploymentState } from "~/utils/deploymentLog";
import type { Deployment } from "~/types";
import type { DockerDeployment } from "~/services/dockerService";

const props = defineProps<{
  record: Deployment | DockerDeployment;
  serverId: string;
  subject: string;
  branch?: string;
}>();
const { t, locale } = useI18n();
const route = useRoute();
const back = computed(() => {
  const query = { ...route.query };
  delete query.run;
  return { query };
});
const revision = computed(() => {
  const d = props.record;
  return (
    ("site_id" in d ? d.commit_data?.sha || d.git_hash : d.commit_sha)?.slice(
      0,
      7,
    ) || d.id.slice(0, 8)
  );
});
const branchName = computed(
  () =>
    ("site_id" in props.record &&
      props.record.vcs_data?.ref?.replace(/^refs\/heads\//, "")) ||
    props.branch,
);
const state = computed(() => deploymentState(props.record.status));
const start = computed(
  () =>
    ("started_at" in props.record && props.record.started_at) ||
    props.record.created_at,
);
const end = computed(() =>
  "site_id" in props.record
    ? props.record.task?.updated_at || props.record.updated_at
    : props.record.finished_at,
);
const date = computed(() =>
  start.value && Number.isFinite(Date.parse(start.value))
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: "long" }).format(
        new Date(start.value),
      )
    : "",
);
const seconds = computed(() => {
  if (
    !start.value ||
    !end.value ||
    ["running", "pending"].includes(state.value)
  )
    return;
  const duration = Math.round(
    (Date.parse(end.value) - Date.parse(start.value)) / 1000,
  );
  return Number.isFinite(duration) && duration >= 0 ? duration : undefined;
});
const icons = {
  completed: "lucide:circle-check",
  failed: "lucide:circle-x",
  running: "lucide:loader-circle",
  pending: "lucide:clock",
  cancelled: "lucide:circle-minus",
};
</script>
<template>
  <section class="min-w-0">
    <header class="space-y-3 border-b pb-6 pt-2">
      <div
        class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
      >
        <div class="flex items-center gap-2">
          <NuxtLink :to="back" class="hover:text-foreground hover:underline">{{
            t("site.deployments.title")
          }}</NuxtLink>
          <span aria-hidden="true">/</span
          ><span class="font-mono text-foreground">{{ revision }}</span>
        </div>
        <time v-if="date" :datetime="start || undefined">{{ date }}</time>
      </div>
      <h1 class="text-3xl font-semibold tracking-tight">
        {{ t("site.deploymentLogs.title") }}
      </h1>
      <div
        class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground"
      >
        <span class="inline-flex items-center gap-1.5"
          ><Icon name="lucide:globe" />{{ subject }}</span
        >
        <span v-if="branchName" class="inline-flex items-center gap-1.5"
          ><Icon name="lucide:git-branch" />{{ branchName }}</span
        >
        <span
          class="inline-flex items-center gap-1.5"
          :class="{
            'text-red-700 dark:text-red-400': state === 'failed',
            'text-emerald-600 dark:text-emerald-400': state === 'completed',
          }"
        >
          <Icon
            :name="icons[state]"
            :class="{ 'motion-safe:animate-spin': state === 'running' }"
          />{{ t("site.deploymentLogs.states." + state) }}
        </span>
        <span v-if="seconds !== undefined">{{
          t("site.deploymentLogs.seconds", { n: seconds })
        }}</span>
      </div>
    </header>
    <ServerLogViewer
      v-if="record.task_id"
      :key="record.task_id"
      :server-id="serverId"
      entity="task"
      :entity-id="record.task_id"
      :archived="['failed', 'cancelled', 'completed'].includes(state)"
      from-beginning
    >
      <template #default="{ raw, error, waiting, retry }">
        <SharedDeploymentOutput
          :raw="raw"
          :status="record.status"
          :error="error"
          :waiting="waiting"
          @retry="retry"
        />
      </template>
    </ServerLogViewer>
  </section>
</template>
