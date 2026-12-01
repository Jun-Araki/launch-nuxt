<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { computed, reactive, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { Switch } from "~/components/ui/switch";
import { Label } from "~/components/ui/label";
import { Button } from "~/components/ui/button";
import FeatureConfirmationDialog from "~/components/site/FeatureConfirmationDialog.vue";

import type { LaravelResourceTab, Site } from "~/types";

interface Props {
  serverId: string;
  site: Site;
  manualResources?: Record<string, LaravelResourceTab>;
}

const props = defineProps<Props>();
const { t } = useI18n();
const { canEdit } = useCan();

const emit = defineEmits<{
  updated: [];
}>();

interface Feature {
  id: string;
  name: string;
  description: string;
  icon: string;
  enabled: boolean;
  pending: boolean;
  alwaysVisible: boolean;
  needsConfirmation: boolean;
}

type FeatureAction = "enable" | "disable";
const requests = reactive(
  new Map<string, { action: FeatureAction; accepted: boolean }>(),
);

const isFeatureEnabled = (featureName: string): boolean => {
  const enabledFeatures = props.site.enabled_features || [];
  return enabledFeatures.some((feature) => {
    if (typeof feature === "string") {
      return feature === featureName;
    }
    if (typeof feature === "object" && feature !== null) {
      return (feature as { name?: string }).name === featureName;
    }
    return false;
  });
};

const features = computed<Feature[]>(() => {
  const pendingFeatures = props.site.pending_features || [];
  const detectedFeatures = props.site.features || [];

  return [
    {
      id: "scheduler",
      name: t("site.laravelFeatures.schedulerName"),
      description: t("site.laravelFeatures.schedulerDescription"),
      icon: "lucide:calendar",
      enabled: isFeatureEnabled("scheduler"),
      pending: pendingFeatures.includes("scheduler"),
      alwaysVisible: true,
      needsConfirmation: false,
    },
    {
      id: "queue",
      name: t("site.laravelFeatures.queueName"),
      description: t("site.laravelFeatures.queueDescription"),
      icon: "lucide:database",
      enabled: isFeatureEnabled("queue"),
      pending: pendingFeatures.includes("queue"),
      alwaysVisible: true,
      needsConfirmation: false,
    },
    {
      id: "horizon",
      name: t("site.laravelFeatures.horizonName"),
      description: t("site.laravelFeatures.horizonDescription"),
      icon: "lucide:bar-chart-3",
      enabled: isFeatureEnabled("horizon"),
      pending: pendingFeatures.includes("horizon"),
      alwaysVisible: detectedFeatures.includes("horizon"),
      needsConfirmation: true,
    },
    {
      id: "inertia",
      name: t("site.laravelFeatures.inertiaName"),
      description: t("site.laravelFeatures.inertiaDescription"),
      icon: "lucide:layers",
      enabled: isFeatureEnabled("inertia"),
      pending: pendingFeatures.includes("inertia"),
      alwaysVisible: detectedFeatures.includes("inertia"),
      needsConfirmation: true,
    },
    {
      id: "reverb",
      name: t("site.laravelFeatures.reverbName"),
      description: t("site.laravelFeatures.reverbDescription"),
      icon: "lucide:radio",
      enabled: isFeatureEnabled("reverb"),
      pending: pendingFeatures.includes("reverb"),
      alwaysVisible: detectedFeatures.includes("reverb"),
      needsConfirmation: true,
    },
  ];
});

const isPending = (feature: Feature) =>
  feature.pending || requests.has(feature.id);

const management = (feature: Feature) => {
  if (feature.enabled || isPending(feature)) return null;
  const conflict =
    feature.id === "queue"
      ? "horizon"
      : feature.id === "horizon"
        ? "queue"
        : "";
  const existing = props.manualResources?.[feature.id];
  const source = existing || props.manualResources?.[conflict];
  if (!source) return null;
  const actionKeys = {
    queues: "site.laravelOperations.manageQueues",
    scheduler: "site.laravelOperations.manageSchedules",
    daemons: "site.laravelOperations.manageDaemons",
  };
  return {
    action: t(actionKeys[source]),
    state: existing
      ? t("site.laravelOperations.manuallyConfigured")
      : t("site.laravelOperations.configurationConflict", {
          feature: features.value.find(({ id }) => id === conflict)?.name,
        }),
    to:
      source === "queues"
        ? { query: { tab: "queues" } }
        : {
            path: `/servers/${props.serverId}`,
            query: { tab: source === "scheduler" ? "schedulers" : "daemons" },
          },
  };
};
const operationFeatures = computed(() =>
  features.value.map((feature) => ({
    ...feature,
    management: management(feature),
  })),
);

const settingsFeatures = computed(() =>
  operationFeatures.value.filter(
    (feature) =>
      feature.alwaysVisible ||
      feature.enabled ||
      feature.pending ||
      props.manualResources?.[feature.id],
  ),
);

const featureState = (feature: Feature) => {
  if (isPending(feature)) {
    const action = requests.get(feature.id)?.action;
    return action === "disable" || (!action && feature.enabled)
      ? "disabling"
      : "enabling";
  }
  return feature.enabled ? "stateEnabled" : "stateDisabled";
};

const hasPendingFeature = computed(
  () =>
    Boolean(props.site.pending_features?.length) ||
    Array.from(requests.values()).some((request) => request.accepted),
);
const { pause, resume } = useIntervalFn(() => emit("updated"), 3000, {
  immediate: false,
});
watch(hasPendingFeature, (pending) => (pending ? resume() : pause()), {
  immediate: true,
});

watch(
  () => props.site,
  (site, previous) => {
    if (site.id !== previous.id) {
      requests.clear();

      return;
    }
    for (const [feature, request] of requests) {
      if (!request.accepted || site.pending_features?.includes(feature))
        continue;
      requests.delete(feature);
      if (isFeatureEnabled(feature) === (request.action === "enable")) {
        toast.success(
          t(
            request.action === "enable"
              ? "site.laravelFeatures.enabled"
              : "site.laravelFeatures.disabled",
          ),
        );
      } else {
        toast.error(
          t(
            request.action === "enable"
              ? "site.laravelFeatures.enableFailed"
              : "site.laravelFeatures.disableFailed",
          ),
        );
      }
    }
  },
);

// Confirmation dialog state
const confirmDialog = ref({
  open: false,
  featureId: "",
  featureName: "",
  action: "enable" as FeatureAction,
});

const handleToggle = (feature: Feature) => {
  if (!canEdit.value || isPending(feature) || management(feature)) return;
  const action = feature.enabled ? "disable" : "enable";

  if (feature.needsConfirmation) {
    confirmDialog.value = {
      open: true,
      featureId: feature.id,
      featureName: feature.name,
      action,
    };
  } else {
    toggleFeature(feature.id, action, {});
  }
};

const handleConfirm = (options: {
  delete_queues?: boolean;
  configure_env?: boolean;
  update_caddyfile?: boolean;
}) => {
  toggleFeature(
    confirmDialog.value.featureId,
    confirmDialog.value.action,
    options,
  );
};

const toggleFeature = async (
  featureId: string,
  action: FeatureAction,
  options: Record<string, unknown>,
) => {
  if (
    !canEdit.value ||
    requests.has(featureId) ||
    props.site.pending_features?.includes(featureId)
  )
    return;
  const siteId = props.site.id;
  requests.set(featureId, { action, accepted: false });
  try {
    await $api(
      `/servers/${props.serverId}/sites/${siteId}/features/${featureId}/${action}`,
      {
        method: "POST",
        body: options,
      },
    );
    if (props.site.id !== siteId) return;
    requests.set(featureId, { action, accepted: true });
    emit("updated");
  } catch (error: unknown) {
    if (props.site.id !== siteId) return;
    requests.delete(featureId);
    const err = error as {
      data?: { message?: string };
      statusCode?: number;
      status?: number;
    };
    if ((err.statusCode ?? err.status) === 409) emit("updated");
    toast.error(
      err.data?.message ||
        t(
          action === "enable"
            ? "site.laravelFeatures.enableFailed"
            : "site.laravelFeatures.disableFailed",
        ),
    );
  }
};
</script>

<template>
  <section class="space-y-3">
    <h2 class="text-lg font-semibold">{{ t("site.laravelFeatures.title") }}</h2>
    <ul class="divide-y rounded-lg border bg-card">
      <li
        v-for="feature in settingsFeatures"
        :key="feature.id"
        class="flex items-center justify-between gap-3 px-4 py-3 sm:gap-5"
      >
        <div class="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            class="grid size-8 shrink-0 place-items-center rounded-md bg-muted"
          >
            <Icon
              :name="feature.icon"
              class="size-4 text-foreground"
              aria-hidden="true"
            />
          </span>
          <div class="min-w-0">
            <Label
              :for="feature.management ? undefined : `${feature.id}-toggle`"
              class="text-sm font-medium leading-5"
            >
              {{ feature.name }}
            </Label>
            <p
              :id="`${feature.id}-description`"
              class="text-xs leading-5 text-muted-foreground"
            >
              {{ feature.description }}
            </p>
            <div
              v-if="feature.id === 'queue'"
              class="text-xs text-muted-foreground"
            >
              <slot name="queue-status" />
            </div>
          </div>
        </div>
        <div
          class="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3"
        >
          <span
            role="status"
            class="text-xs font-medium"
            :class="
              feature.enabled && !isPending(feature)
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-muted-foreground'
            "
          >
            <span class="sr-only">{{ feature.name }}</span>
            {{
              feature.management?.state ||
              t(`site.laravelFeatures.${featureState(feature)}`)
            }}
          </span>
          <Button
            v-if="feature.management"
            as-child
            variant="outline"
            size="sm"
          >
            <NuxtLink :to="feature.management.to">{{
              feature.management.action
            }}</NuxtLink>
          </Button>
          <Switch
            v-else
            :id="`${feature.id}-toggle`"
            :aria-describedby="`${feature.id}-description`"
            :model-value="feature.enabled"
            :disabled="!canEdit || isPending(feature)"
            @update:model-value="handleToggle(feature)"
          />
        </div>
      </li>
    </ul>
  </section>

  <FeatureConfirmationDialog
    v-model:open="confirmDialog.open"
    :feature-id="confirmDialog.featureId"
    :feature-name="confirmDialog.featureName"
    :action="confirmDialog.action"
    :queue-enabled="isFeatureEnabled('queue')"
    @confirm="handleConfirm"
  />
</template>
