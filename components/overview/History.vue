<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { watch } from "vue";
import type { Deployment } from "~/types";
import type { DockerDeployment } from "~/services/dockerService";
import { Badge } from "~/components/ui/badge";

const props = defineProps<{
  serverId: string;
  records: (Deployment | DockerDeployment)[];
  loading?: boolean;
  failed?: boolean;
  database?: boolean;
  historyTab?: "tab" | "subtab";
}>();
const emit = defineEmits<{ refresh: [] }>();
const { t, locale } = useI18n();
const activeStatuses = [
  "pending",
  "installing",
  "running",
  "building",
  "deploying",
];
const rows = computed(() =>
  props.records
    .map((record) => {
      const native = "site_id" in record;
      const title = native
        ? record.commit_data?.message
        : record.commit_msg || record.image_ref;
      const branch = native
        ? record.vcs_data?.ref?.replace(/^refs\/heads\//, "")
        : "";
      const sha = native
        ? record.commit_data?.sha || record.git_hash
        : record.commit_sha;
      const active = activeStatuses.includes(record.status);
      const running = active && record.status !== "pending";
      const nativeStatus =
        record.status === "installing" ? "deploying" : record.status;
      const completed = ["success", "completed", "finished"].includes(
        record.status,
      );
      const failed = ["failed", "timeout"].includes(record.status);
      const label = completed
        ? t("site.status.completed")
        : failed
          ? t("site.status.failed")
          : native
            ? t("site.status." + nativeStatus, nativeStatus)
            : t("workload.status." + record.status, record.status);
      const verb = !native && record.action;
      return {
        id: record.id,
        task: record.task_id,
        active,
        running,
        runUrl:
          !native &&
          record.trigger_source === "github_actions" &&
          /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/\d+\/?$/.test(
            record.gha_run_url || "",
          )
            ? record.gha_run_url
            : null,
        label,
        icon: running
          ? "lucide:loader-circle"
          : completed
            ? "lucide:circle-check"
            : failed
              ? "lucide:circle-x"
              : "lucide:clock",
        variant: active
          ? ("orange" as const)
          : completed
            ? ("green" as const)
            : failed
              ? ("red" as const)
              : ("secondary" as const),
        title:
          title?.split("\n")[0] ||
          (verb
            ? t("workload.deployments.action." + verb, verb)
            : t("site.laravelOperations.deployment")),
        ref: [branch, sha?.slice(0, 7)].filter(Boolean).join(" · "),
        date: record.created_at || (!native && record.started_at) || "",
      };
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
);
const current = computed(
  () =>
    rows.value.find((row) => row.running) ||
    rows.value.find((row) => row.active),
);
// A task ID or terminal event can arrive while the socket is disconnected.
const { pause, resume } = useIntervalFn(() => emit("refresh"), 5000, {
  immediate: false,
});
watch(
  () => !!current.value,
  (live) => (live ? resume() : pause()),
  { immediate: true },
);
const hasReference = computed(() =>
  rows.value.slice(0, 3).some((row) => row.ref),
);
const formatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
    }),
);
const dateLabel = (date: string) =>
  Number.isFinite(Date.parse(date))
    ? formatter.value.format(new Date(date))
    : "—";
</script>
<template>
  <section
    v-if="rows.length || loading || failed || database"
    class="space-y-4 rounded-lg border bg-card p-4 sm:p-5"
  >
    <div v-if="current" class="space-y-3 border-b pb-4">
      <h2 class="text-lg font-semibold">
        {{
          t(
            database
              ? "site.overview.currentAction"
              : "site.overview.currentDeployment",
          )
        }}
      </h2>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <Badge variant="warning"
            ><Icon
              :name="current.icon"
              class="size-3.5"
              :class="{ 'motion-safe:animate-spin': current.running }"
            />{{ current.label }}</Badge
          >
          <p class="break-words font-medium">{{ current.title }}</p>
          <p v-if="current.ref" class="text-xs text-muted-foreground">
            {{ current.ref }}
          </p>
        </div>
        <SiteDeploymentLogs
          v-if="current.task"
          :key="current.task"
          :task-id="current.task"
          :tab="database ? 'general' : historyTab || 'tab'"
          live
        />
        <a
          v-else-if="current.runUrl"
          :href="current.runUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
          ><Icon name="simple-icons:github" class="size-4" />{{
            t("workload.githubActions.title")
          }}</a
        >
      </div>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="font-semibold">
        {{
          t(
            database
              ? "site.overview.recentActions"
              : "workload.application.general.operational.recentTitle",
          )
        }}
      </h2>
      <NuxtLink
        v-if="historyTab"
        :to="{ query: { [historyTab]: 'deployments' } }"
        class="text-sm text-muted-foreground hover:text-foreground hover:underline"
        >{{ t("site.laravelOperations.viewDeployments") }}</NuxtLink
      >
    </div>
    <p v-if="failed" role="status" class="text-sm text-muted-foreground">
      {{ t("workload.application.general.operational.historyUnavailable") }}
    </p>
    <div v-if="rows.length" class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="text-xs text-muted-foreground">
          <tr class="border-b">
            <th class="p-2 font-medium">{{ t("site.common.status") }}</th>
            <th class="p-2 font-medium">
              {{
                t(
                  database
                    ? "workload.database.deployments.action"
                    : "site.laravelOperations.deployment",
                )
              }}
            </th>
            <th
              v-if="hasReference"
              class="hidden p-2 font-medium sm:table-cell"
            >
              {{ t("site.overview.revision") }}
            </th>
            <th class="p-2 font-medium">{{ t("site.overview.startedAt") }}</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          <tr v-for="row in rows.slice(0, 3)" :key="row.id">
            <td class="p-2">
              <Badge :variant="row.variant" class="h-auto px-2 py-0.5"
                ><Icon
                  :name="row.icon"
                  class="size-3.5"
                  :class="{ 'motion-safe:animate-spin': row.running }"
                />{{ row.label }}</Badge
              >
            </td>
            <td class="max-w-60 break-words p-2">{{ row.title }}</td>
            <td
              v-if="hasReference"
              class="hidden p-2 text-muted-foreground sm:table-cell"
            >
              {{ row.ref || "—" }}
            </td>
            <td class="p-2 text-muted-foreground">
              <time :datetime="row.date">{{ dateLabel(row.date) }}</time>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="!failed" role="status" class="text-sm text-muted-foreground">
      {{ t(loading ? "workload.actions.loading" : "site.overview.noActions") }}
    </p>
  </section>
</template>
