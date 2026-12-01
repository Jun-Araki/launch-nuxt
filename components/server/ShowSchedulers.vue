<script setup lang="ts">
import { toast } from "vue-sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import type { Cron, Server } from "~/types";

interface Props {
  server: Server;
}

const props = defineProps<Props>();
const { t } = useI18n();
const { canEdit, canDelete } = useCan();
const serverId = computed(() => props.server.id);

const schedulers = ref<Cron[]>([]);
const isLoading = ref(true);
const confirmationDialog = ref<InstanceType<
  typeof import("~/components/shared/ConfirmationDialog.vue").default
> | null>(null);

// Log viewer state
const selectedSchedulerForLogs = ref<Cron | null>(null);
const isLogDialogOpen = ref(false);

// Edit dialog state
const selectedSchedulerForEdit = ref<Cron | null>(null);
const isEditDialogOpen = ref(false);

const viewLogs = (cron: Cron) => {
  selectedSchedulerForLogs.value = cron;
  isLogDialogOpen.value = true;
};

const editScheduler = (cron: Cron) => {
  if (!canEdit.value) return;
  selectedSchedulerForEdit.value = cron;
  isEditDialogOpen.value = true;
};

const fetchData = async () => {
  try {
    const data = await $api<{ data: Cron[] }>(
      `/servers/${serverId.value}/crons`,
    );
    schedulers.value = data.data;
  } catch {
    toast.error(t("server.schedulers.loadFailed"));
  } finally {
    isLoading.value = false;
  }
};

const schedulerLabel = (cron: Cron) => {
  if (cron.source === "saved_script" || cron.script_id)
    return cron.script_name || t("server.schedulerForm.savedCopy");
  if (cron.source === "inline_script" || cron.script_content)
    return t("server.schedulerForm.scriptContent");
  return cron.command;
};
const schedulerSource = (cron: Cron) =>
  cron.source ||
  (cron.script_id
    ? "saved_script"
    : cron.script_content
      ? "inline_script"
      : "command");

const deleteScheduler = async (cron: Cron) => {
  if (!canDelete.value || !confirmationDialog.value) return;

  const result = await confirmationDialog.value.show({
    title: t("server.schedulers.deleteTitle"),
    description: t("server.schedulers.deleteDescription"),
    confirmText: t("server.common.delete"),
    cancelText: t("server.common.cancel"),
    destructive: true,
    helpText: t("server.schedulers.deleteHelp"),
    inputVerificationText: schedulerLabel(cron),
  });

  if (result.ok) {
    if (!canDelete.value) return;
    try {
      await $api(`/servers/${serverId.value}/crons/${cron.id}`, {
        method: "DELETE",
      });
      schedulers.value = schedulers.value.filter((s) => s.id !== cron.id);
      toast.success(t("server.schedulers.deleteSuccess"));
    } catch {
      toast.error(t("server.schedulers.deleteFailed"));
    }
  } else {
    toast.info(t("server.common.cancelled"));
  }
};

const handleSchedulerUpdated = () => {
  isEditDialogOpen.value = false;
  selectedSchedulerForEdit.value = null;
  fetchData();
};

// Clean up selected scheduler when dialog closes
watch(isEditDialogOpen, (open) => {
  if (!open) {
    selectedSchedulerForEdit.value = null;
  }
});

const refreshSchedulers = useLiveRefresh(fetchData);
useServerModelEvents("cron", serverId, refreshSchedulers);

onMounted(fetchData);
</script>

<template>
  <div>
    <SharedConfirmationDialog ref="confirmationDialog" />

    <!-- Log Viewer Dialog -->
    <Dialog v-model:open="isLogDialogOpen">
      <DialogContent
        class="h-[85vh] sm:max-w-7xl flex flex-col overflow-hidden"
      >
        <DialogHeader class="shrink-0">
          <DialogTitle class="text-xl">{{
            t("server.schedulers.logs")
          }}</DialogTitle>
          <DialogDescription>{{
            selectedSchedulerForLogs
              ? schedulerLabel(selectedSchedulerForLogs)
              : ""
          }}</DialogDescription>
        </DialogHeader>
        <div class="flex flex-col flex-1 min-h-0 pt-2.5">
          <ServerLogViewer
            v-if="isLogDialogOpen && selectedSchedulerForLogs"
            :server-id="server.id"
            entity="cron"
            :entity-id="selectedSchedulerForLogs.id"
            type-switcher
            no-timestamp
            container-class-name="h-full"
          />
        </div>
      </DialogContent>
    </Dialog>

    <!-- Edit Scheduler Dialog -->
    <ServerCreateScheduler
      v-if="canEdit && selectedSchedulerForEdit"
      v-model:open="isEditDialogOpen"
      :server="server"
      :cron="selectedSchedulerForEdit"
      hide-trigger
      @updated="handleSchedulerUpdated"
    />

    <div class="mb-4 flex items-start justify-between gap-4">
      <div>
        <h3 class="text-lg font-semibold">
          {{ t("server.schedulers.title") }}
        </h3>
        <p class="text-sm text-muted-foreground">
          {{ t("server.schedulers.description") }}
        </p>
      </div>
      <ServerCreateScheduler
        v-if="canEdit && schedulers.length > 0"
        :server="server"
        @created="fetchData"
      />
    </div>

    <div v-if="isLoading" class="flex items-center justify-center py-8">
      <Icon
        name="lucide:loader-2"
        class="h-6 w-6 animate-spin text-muted-foreground"
      />
    </div>

    <template v-else>
      <SharedDataTable
        :data="schedulers"
        :columns="[
          {
            key: 'command',
            label: t('server.schedulers.command'),
            width: '25%',
          },
          { key: 'user', label: t('server.schedulers.user'), width: '15%' },
          {
            key: 'frequency',
            label: t('server.schedulers.frequency'),
            width: '20%',
          },
          { key: 'status', label: t('server.schedulers.status'), width: '15%' },
          {
            key: 'installed_at',
            label: t('server.schedulers.installed'),
            width: '15%',
            type: 'relative-date',
          },
        ]"
        :actions="[
          {
            label: t('server.schedulers.viewLogs'),
            icon: 'lucide:scroll-text',
            onClick: viewLogs,
          },
          {
            label: t('server.common.edit'),
            icon: 'lucide:pencil',
            onClick: editScheduler,
            show: () => canEdit,
          },
          {
            label: t('server.common.delete'),
            icon: 'lucide:trash-2',
            onClick: deleteScheduler,
            show: () => canDelete,
            destructive: true,
          },
        ]"
        :empty-title="t('server.schedulers.empty')"
        empty-icon="lucide:clock"
      >
        <template #empty>
          <ServerCreateScheduler
            v-if="canEdit"
            :server="server"
            @created="fetchData"
          />
        </template>

        <template #cell-command="{ row }">
          <div class="min-w-0 space-y-1">
            <p
              class="max-w-md truncate text-sm"
              :class="{ 'font-mono': schedulerSource(row) === 'command' }"
              :title="schedulerLabel(row)"
            >
              {{ schedulerLabel(row) }}
            </p>
            <span
              class="inline-flex items-center gap-1 text-xs text-muted-foreground"
            >
              <Icon
                :name="
                  schedulerSource(row) === 'command'
                    ? 'lucide:terminal'
                    : 'lucide:file-code'
                "
                class="h-3 w-3"
              />
              {{ t(`server.schedulerForm.sources.${schedulerSource(row)}`) }}
            </span>
          </div>
        </template>

        <template #cell-frequency="{ row }">
          <SharedCronSchedule :expression="row.expression || row.frequency" />
        </template>

        <template #cell-status="{ row }">
          <SharedInstallationStatus v-bind="row" />
        </template>
      </SharedDataTable>
    </template>
  </div>
</template>
