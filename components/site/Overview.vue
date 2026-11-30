<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Deployment, Server, Site } from "~/types";
import { phpVersionLabel } from "~/utils/phpVersions";
import OverviewHeader from "~/components/overview/Header.vue";
import OverviewHistory from "~/components/overview/History.vue";

const props = defineProps<{ server: Server; site: Site }>();
const emit = defineEmits<{
  updated: [];
  "auto-deploy-updated": [enabled: boolean];
}>();
const { t } = useI18n();
const { canEdit } = useCan();
const siteDetails = computed(() => {
  const types = {
    laravel: "Laravel",
    generic: t("site.types.genericPhp"),
    wordpress: "WordPress",
    phpmyadmin: "phpMyAdmin",
    static: "Static HTML",
  };
  return [
    types[props.site.type] || props.site.type,
    props.site.php_version && phpVersionLabel(props.site.php_version),
    props.site.repository_branch,
  ].filter((v): v is string => !!v);
});
const https = computed(() => {
  const setting = props.site.tls_setting;
  const pending = props.site.pending_tls_update_since;
  if (!setting && !pending) return null;
  const key = pending
    ? "httpsUpdating"
    : setting === "auto"
      ? "automaticHttps"
      : setting === "off"
        ? "httpsDisabled"
        : "httpsConfigured";
  return {
    label: t("site.laravelOperations." + key),
    configured: !!setting && setting !== "off" && !pending,
  };
});
const endpoint = computed(
  () =>
    "/servers/" + props.server.id + "/sites/" + props.site.id + "/deployments",
);
const deployments = ref<Deployment[]>([]);
const loading = ref(true);
const failed = ref(false);
const historyRevision = ref(0);
let readingHistory = false;
watch(
  [
    endpoint,
    historyRevision,
    () => props.site.latest_deployment?.id,
    () => props.site.latest_deployment?.status,
  ],
  async ([url], previous, onCleanup) => {
    let stale = false;
    readingHistory = true;
    onCleanup(() => {
      stale = true;
    });
    if (url !== previous?.[0]) {
      deployments.value = [];
      loading.value = true;
      failed.value = false;
    }
    try {
      const { data } = await $api<{ data: Deployment[] }>(url);
      if (!stale) {
        deployments.value = data;
        failed.value = false;
      }
    } catch {
      if (!stale) failed.value = true;
    } finally {
      if (!stale) {
        loading.value = false;
        readingHistory = false;
      }
    }
  },
  { immediate: true },
);
const records = computed(() => {
  const latest = props.site.latest_deployment;
  if (!latest) return deployments.value;
  const fetched = deployments.value.find((row) => row.id === latest.id);
  // A canonical history row can arrive before the parent receives its terminal event.
  const row =
    fetched &&
    (Date.parse(fetched.updated_at) > Date.parse(latest.updated_at) ||
      ["finished", "completed", "failed", "timeout"].includes(fetched.status))
      ? fetched
      : {
          ...fetched,
          ...latest,
          task_id: latest.task_id || fetched?.task_id || "",
          commit_data: { ...fetched?.commit_data, ...latest.commit_data },
          vcs_data: { ...fetched?.vcs_data, ...latest.vcs_data },
        };
  return [row, ...deployments.value.filter((item) => item.id !== latest.id)];
});
const installation = computed(() => {
  if (props.site.installation_failed_at)
    return {
      label: t("site.overview.installFailed"),
      date: props.site.installation_failed_at,
    };
  if (props.site.installed_at)
    return {
      label: t("site.overview.siteInstalled"),
      date: props.site.installed_at,
    };
  return null;
});
const runtimeDetails = computed(() =>
  [
    { label: t("workload.fields.path"), value: props.site.path },
    { label: t("site.settings.webFolder"), value: props.site.web_folder },
  ].filter((row) => row.value),
);
const canAutoDeploy = computed(
  () => !["wordpress", "phpmyadmin"].includes(props.site.type),
);
</script>
<template>
  <div class="space-y-5">
    <OverviewHeader
      :name="site.address || site.name"
      :details="siteDetails"
      :repository="site.repository?.html_url || site.repository_url"
      :repository-name="site.repository?.full_name"
      :https="https"
    >
      <template v-if="site.zero_downtime_deployment" #status>
        <span class="rounded-md border px-2 py-0.5 text-xs font-medium">{{
          t("site.deployBlock.zeroDowntime")
        }}</span>
      </template>
      <template v-if="canAutoDeploy && canEdit" #actions>
        <SiteAutodeploy
          class="ms-auto shrink-0 self-start whitespace-nowrap sm:mt-1"
          :server-id="server.id"
          :site-id="site.id"
          :auto-deployment="site.auto_deployment"
          @updated="emit('auto-deploy-updated', $event)"
        />
      </template>
    </OverviewHeader>
    <SiteLoadBalancedBanner :site="site" />
    <OverviewHistory
      v-if="records.length || failed || !installation"
      :server-id="server.id"
      :records="records"
      :loading="loading"
      :failed="failed"
      :history-tab="canAutoDeploy ? 'tab' : undefined"
      @refresh="!readingHistory && historyRevision++"
    />
    <div
      v-else
      class="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm"
    >
      <span class="font-medium">{{ installation.label }}</span>
      <SharedDateTooltip :date="installation.date" />
    </div>
    <SiteLaravelOverview
      v-if="site.type === 'laravel'"
      :server-id="server.id"
      :site="site"
      @updated="emit('updated')"
    />
    <OverviewDetails v-else-if="runtimeDetails.length" :rows="runtimeDetails" />
  </div>
</template>
