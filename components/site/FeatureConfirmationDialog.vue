<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";

interface Props {
  open: boolean;
  featureId: string;
  featureName: string;
  action: "enable" | "disable";
  queueEnabled: boolean;
}

const props = defineProps<Props>();
const { t } = useI18n();

const emit = defineEmits<{
  "update:open": [value: boolean];
  confirm: [
    options: {
      delete_queues?: boolean;
      configure_env?: boolean;
      update_caddyfile?: boolean;
    },
  ];
}>();

const deleteQueues = ref(false);
const configureEnv = ref(true);
const updateCaddyfile = ref(true);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    deleteQueues.value = false;
    configureEnv.value = true;
    updateCaddyfile.value = true;
  },
);

const dialogTitle = computed(() => {
  return t(
    props.action === "enable"
      ? "site.featureDialog.enableTitle"
      : "site.featureDialog.disableTitle",
    { feature: props.featureName },
  );
});

const dialogDescription = computed(() => {
  if (props.action === "enable") {
    switch (props.featureId) {
      case "horizon":
        return t("site.featureDialog.horizonDescription");
      case "reverb":
        return t("site.featureDialog.reverbDescription");
      case "inertia":
        return t("site.featureDialog.inertiaDescription");
      default:
        return t("site.featureDialog.enableDescription", {
          feature: props.featureName,
        });
    }
  }

  return t("site.featureDialog.disableDescription", {
    feature: props.featureName,
  });
});

const showDeleteQueuesOption = computed(() => {
  return (
    props.featureId === "horizon" &&
    props.action === "enable" &&
    props.queueEnabled
  );
});

const showConfigureEnvOption = computed(() => {
  return props.featureId === "reverb" && props.action === "enable";
});

const showUpdateCaddyfileOption = computed(() => {
  return props.featureId === "reverb" && props.action === "enable";
});

function handleConfirm() {
  if (showDeleteQueuesOption.value && !deleteQueues.value) return;
  const options: {
    delete_queues?: boolean;
    configure_env?: boolean;
    update_caddyfile?: boolean;
  } = {};

  if (showDeleteQueuesOption.value) {
    options.delete_queues = deleteQueues.value;
  }

  if (showConfigureEnvOption.value) {
    options.configure_env = configureEnv.value;
  }

  if (showUpdateCaddyfileOption.value) {
    options.update_caddyfile = updateCaddyfile.value;
  }

  emit("confirm", options);
  emit("update:open", false);
}

function handleClose(open: boolean) {
  emit("update:open", open);
}
</script>

<template>
  <AlertDialog :open="open" @update:open="handleClose">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ dialogTitle }}</AlertDialogTitle>
        <AlertDialogDescription>{{ dialogDescription }}</AlertDialogDescription>
      </AlertDialogHeader>

      <div
        v-if="
          showDeleteQueuesOption ||
          showConfigureEnvOption ||
          showUpdateCaddyfileOption
        "
        class="space-y-3 py-2"
      >
        <div
          v-if="showDeleteQueuesOption"
          class="flex items-start gap-3 rounded-md border bg-muted/30 p-3"
        >
          <Checkbox
            id="delete-queues"
            :model-value="deleteQueues"
            @update:model-value="deleteQueues = $event === true"
          />
          <Label for="delete-queues" class="text-sm font-medium leading-5">
            {{ t("site.featureDialog.replaceQueueFeature") }}
          </Label>
        </div>

        <div
          v-if="showConfigureEnvOption"
          class="flex items-start gap-3 rounded-md border bg-muted/30 p-3"
        >
          <Checkbox
            id="configure-env"
            :model-value="configureEnv"
            @update:model-value="configureEnv = $event === true"
          />
          <Label for="configure-env" class="text-sm font-medium leading-5">
            {{ t("site.featureDialog.configureEnv") }}
          </Label>
        </div>

        <div
          v-if="showUpdateCaddyfileOption"
          class="flex items-start gap-3 rounded-md border bg-muted/30 p-3"
        >
          <Checkbox
            id="update-caddyfile"
            :model-value="updateCaddyfile"
            @update:model-value="updateCaddyfile = $event === true"
          />
          <Label for="update-caddyfile" class="text-sm font-medium leading-5">
            {{ t("site.featureDialog.updateCaddyfile") }}
          </Label>
        </div>
      </div>

      <AlertDialogFooter>
        <AlertDialogCancel>{{ t("site.common.cancel") }}</AlertDialogCancel>
        <AlertDialogAction
          :disabled="showDeleteQueuesOption && !deleteQueues"
          @click="handleConfirm"
        >
          {{
            action === "enable"
              ? t("site.featureDialog.enable")
              : t("site.featureDialog.disable")
          }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
