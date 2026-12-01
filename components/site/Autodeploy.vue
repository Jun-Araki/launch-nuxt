<script setup lang="ts">
import { toast } from "vue-sonner";
import { Switch } from "~/components/ui/switch";

interface Props {
  serverId: string;
  siteId: string;
  autoDeployment?: boolean;
  hideLabel?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  autoDeployment: false,
});
const { t } = useI18n();
const { canEdit } = useCan();

const emit = defineEmits<{
  updated: [enabled: boolean];
}>();

const isEnabled = ref(props.autoDeployment);
const isLoading = ref(false);

// Sync with prop changes
watch(
  () => props.autoDeployment,
  (newVal) => {
    isEnabled.value = newVal;
  },
);

const toggleAutodeploy = async (enabled: boolean) => {
  if (!canEdit.value || isLoading.value) return;
  isLoading.value = true;
  try {
    await $api(`/servers/${props.serverId}/sites/${props.siteId}/autodeploy`, {
      method: "POST",
      body: { enabled },
    });
    isEnabled.value = enabled;
    toast.success(
      enabled ? t("site.autoDeploy.enabled") : t("site.autoDeploy.disabled"),
    );
    emit("updated", enabled);
  } catch (error: unknown) {
    const err = error as { data?: { message?: string } };
    toast.error(err.data?.message || t("site.autoDeploy.updateFailed"));
  } finally {
    isLoading.value = false;
  }
};
</script>

<template>
  <label v-if="canEdit" class="inline-flex items-center gap-2">
    <Switch
      :aria-label="t('site.autoDeploy.label')"
      :model-value="isEnabled"
      :disabled="isLoading"
      @update:model-value="toggleAutodeploy"
    />
    <span v-if="!hideLabel" class="text-sm text-muted-foreground">
      {{ t("site.autoDeploy.label") }}
    </span>
  </label>
</template>
