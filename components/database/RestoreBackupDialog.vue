<script setup lang="ts">
import { formatDistanceToNow } from "date-fns";
import { enUS, ja } from "date-fns/locale";
import { toast } from "vue-sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import {
  dockerService,
  type DockerDatabase,
  type DockerDatabaseBackupRun,
} from "~/services/dockerService";

// Restore-from-snapshot dialog. Triggered from the backup history sheet
// (Backups.vue) when the user picks a successful run and clicks
// "Restore". The dialog confirms the action and — critically — lets
// the user pick which database to restore INTO. By default that's the
// source database, but the same-server-same-engine constraint allows
// "restore prod snapshot into staging" with a single dropdown choice.
//
// Show engine database names separately from resource labels: a backup
// override can name a different database inside the same container.

interface Props {
  // The database the restore originated from. Used as the default
  // target + to drive the same-engine filter in the dropdown.
  sourceDatabase: DockerDatabase;
  // The backup run row to restore. The dialog body shows when it
  // was taken + the object key so the user can verify they picked
  // the right snapshot.
  run: DockerDatabaseBackupRun | null;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });
const { t } = useI18n();
const { effectiveLocale } = useLocalePreference();

// Same-engine candidates on the same server, refreshed for each confirmation.
const candidates = ref<DockerDatabase[]>([]);
const loadingCandidates = ref(false);
// Selected target ID. Defaults to the source DB (today's restore
// behaviour); changing the dropdown sends a `target_database_id`
// to the backend.
const selectedTargetId = ref<string>("");
const restoring = ref(false);

// Refresh names whenever the dialog opens; discard responses for a previous
// resource so confirmation always describes the current restore destination.
watch(
  () => [
    open.value,
    props.sourceDatabase.id,
    props.sourceDatabase.server_id,
    props.sourceDatabase.team_id,
  ],
  async ([isOpen], _previous, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    if (!isOpen) return;
    selectedTargetId.value = props.sourceDatabase.id;
    candidates.value = [];
    loadingCandidates.value = true;
    try {
      const res = await dockerService.databases.listForServer(
        props.sourceDatabase.server_id,
      );
      if (!current) return;
      candidates.value = (res.data ?? []).filter(
        (d) =>
          d.engine === props.sourceDatabase.engine &&
          d.server_id === props.sourceDatabase.server_id &&
          d.team_id === props.sourceDatabase.team_id,
      );
    } catch (err: unknown) {
      if (!current) return;
      const e = err as { data?: { message?: string } };
      toast.error(e.data?.message || t("workload.database.restore.loadFailed"));
      // Fall back to just the source so the user can still restore in-
      // place even if the listing fails.
      candidates.value = [props.sourceDatabase];
    } finally {
      if (current) loadingCandidates.value = false;
    }
  },
  { immediate: true },
);

// Show "Backup taken X ago" so the user has time context without
// needing to read the raw timestamp.
const runTakenAgo = computed(() => {
  const ts =
    props.run?.finished_at || props.run?.started_at || props.run?.created_at;
  if (!ts) return t("workload.database.restore.unknownTime");
  try {
    return formatDistanceToNow(new Date(ts), {
      addSuffix: true,
      locale: effectiveLocale.value === "ja" ? ja : enUS,
    });
  } catch {
    return ts;
  }
});

// Whether the user picked a different target than the source. Drives
// the extra warning copy + the button label change.
const isCrossDatabase = computed(
  () =>
    selectedTargetId.value !== "" &&
    selectedTargetId.value !== props.sourceDatabase.id,
);

const selectedTarget = computed(
  () => candidates.value.find((d) => d.id === selectedTargetId.value) || null,
);

const isRedis = computed(() => props.sourceDatabase.engine === "redis");
const recordedSource = computed(() => props.run?.source_database);
const targetDatabaseName = computed(() => selectedTarget.value?.database_name);
const sourceDatabaseLabel = computed(() => {
  if (isRedis.value) return t("workload.database.restore.fullInstance");
  if (recordedSource.value === "" && props.sourceDatabase.engine === "mongo") {
    return t("workload.database.restore.fullInstance");
  }
  return recordedSource.value || t("workload.database.restore.unknownSource");
});
const targetDatabaseLabel = computed(() =>
  isRedis.value
    ? t("workload.database.restore.fullInstance")
    : targetDatabaseName.value || t("workload.database.restore.unknownTarget"),
);
const changesNamespace = computed(
  () =>
    !isRedis.value &&
    !!recordedSource.value &&
    !!targetDatabaseName.value &&
    recordedSource.value !== targetDatabaseName.value,
);
const unsupportedMongoSnapshot = computed(
  () => props.sourceDatabase.engine === "mongo" && !recordedSource.value,
);
const restoreBlockedReason = computed(() => {
  if (unsupportedMongoSnapshot.value)
    return t("workload.database.restore.mongoRecoveryRequired");
  if (!isRedis.value && selectedTarget.value && !targetDatabaseName.value) {
    return t("workload.database.restore.targetNameUnavailable");
  }
  return "";
});
const canRestore = computed(
  () =>
    !!props.run &&
    !!selectedTarget.value &&
    !loadingCandidates.value &&
    !restoring.value &&
    !restoreBlockedReason.value,
);

const handleRestore = async () => {
  if (restoring.value || loadingCandidates.value) return;
  if (!props.run) {
    toast.error(t("workload.database.restore.noRun"));
    return;
  }
  if (!selectedTarget.value) {
    toast.error(t("workload.database.restore.selectTarget"));
    return;
  }
  if (restoreBlockedReason.value) {
    toast.error(restoreBlockedReason.value);
    return;
  }
  restoring.value = true;
  try {
    // Only send target_database_id when it differs from source — keeps
    // the payload minimal + matches the backend's "empty = today's
    // behaviour" contract.
    const targetOverride =
      selectedTargetId.value !== props.sourceDatabase.id
        ? selectedTargetId.value
        : undefined;
    await dockerService.databases.restoreBackup(
      props.sourceDatabase.server_id,
      props.sourceDatabase.project_id,
      props.sourceDatabase.id,
      props.run.id,
      targetOverride,
    );
    toast.success(
      isCrossDatabase.value
        ? t("workload.database.restore.restoredInto", {
            name:
              selectedTarget.value?.name ??
              t("workload.database.restore.targetFallback"),
          })
        : t("workload.database.restore.restored"),
    );
    open.value = false;
  } catch (err: unknown) {
    const e = err as { data?: { message?: string } };
    toast.error(e.data?.message || t("workload.database.restore.failed"));
  } finally {
    restoring.value = false;
  }
};
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle class="text-base">
          {{ t("workload.database.restore.title") }}
        </DialogTitle>
        <DialogDescription class="text-xs">
          {{ t("workload.database.restore.description") }}
        </DialogDescription>
      </DialogHeader>

      <!--
        Run summary card — small but important so users can verify
        they're about to restore the RIGHT snapshot before pulling
        the trigger. Shows object key (truncated, font-mono) +
        when it was taken.
      -->
      <div v-if="run" class="rounded-md border bg-muted/40 p-3 text-xs">
        <div class="mb-1 flex items-center justify-between gap-2">
          <span class="font-medium text-foreground">
            {{ t("workload.database.restore.snapshot") }}
          </span>
          <span class="text-muted-foreground">{{ runTakenAgo }}</span>
        </div>
        <code
          v-if="run.object_key"
          class="block break-all font-mono text-[10px] text-muted-foreground"
        >
          {{ run.object_key }}
        </code>
      </div>

      <!--
        Target database picker. Defaults to the source row; user can
        swap to any same-engine database on the same server. The
        cross-database warning under the dropdown only renders when
        the selection actually differs — keeps the dialog calm for
        the common case (restore in place).
      -->
      <div class="space-y-1.5">
        <Label for="restore-target" class="text-xs">
          {{ t("workload.database.restore.restoreInto") }}
        </Label>
        <Select
          :model-value="selectedTargetId"
          :disabled="restoring || loadingCandidates"
          @update:model-value="(v) => (selectedTargetId = String(v))"
        >
          <SelectTrigger id="restore-target" class="h-9 text-sm">
            <SelectValue
              :placeholder="t('workload.database.restore.selectTarget')"
              >{{ selectedTarget?.name }}</SelectValue
            >
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="d in candidates" :key="d.id" :value="d.id">
              <span class="flex items-center gap-2">
                <span class="font-medium">{{ d.name }}</span>
                <span
                  v-if="d.id === sourceDatabase.id"
                  class="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground"
                >
                  {{ t("workload.database.restore.source") }}
                </span>
              </span>
            </SelectItem>
            <SelectItem
              v-if="candidates.length === 0 && !loadingCandidates"
              value="__empty__"
              disabled
            >
              {{ t("workload.database.restore.noCandidates") }}
            </SelectItem>
          </SelectContent>
        </Select>
        <p class="text-[11px] text-muted-foreground">
          {{
            t("workload.database.restore.engineOnly", {
              engine: sourceDatabase.engine,
            })
          }}
        </p>
      </div>

      <dl class="grid grid-cols-2 gap-3 rounded-md border p-3 text-xs">
        <div class="min-w-0">
          <dt class="mb-1 text-muted-foreground">
            {{ t("workload.database.restore.snapshotDatabase") }}
          </dt>
          <dd
            class="break-all font-mono"
            data-testid="restore-source-namespace"
          >
            {{ sourceDatabaseLabel }}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="mb-1 text-muted-foreground">
            {{ t("workload.database.restore.targetDatabase") }}
          </dt>
          <dd
            class="break-all font-mono"
            data-testid="restore-target-namespace"
          >
            {{ targetDatabaseLabel }}
          </dd>
        </div>
      </dl>

      <div
        v-if="restoreBlockedReason"
        role="alert"
        class="space-y-2 rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-700 dark:text-rose-400"
      >
        <p>{{ restoreBlockedReason }}</p>
        <NuxtLink
          v-if="unsupportedMongoSnapshot"
          to="/docs/application/backups#manual-mongodb-recovery"
          class="inline-block underline underline-offset-2"
        >
          {{ t("workload.database.restore.manualRecoveryGuide") }}
        </NuxtLink>
      </div>

      <!--
        Inline warning. Always-on (red) so the user can't miss that
        this is destructive. The text adapts to whether they're
        restoring in-place vs into a different DB — the cross-DB case
        adds "this will overwrite <staging>" which is the most useful
        bit of confirmation for the prod → staging workflow.
      -->
      <div
        v-else
        class="rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-700 dark:text-rose-400"
      >
        <p class="flex items-start gap-2">
          <Icon
            name="lucide:alert-triangle"
            class="mt-0.5 h-3.5 w-3.5 shrink-0"
          />
          <span>
            <template v-if="changesNamespace">
              {{
                t("workload.database.restore.namespaceWarning", {
                  source: recordedSource,
                  target: targetDatabaseName,
                })
              }}
              <span v-if="!isCrossDatabase" class="mt-1 block font-medium">
                {{ t("workload.database.restore.sameContainerMapping") }}
              </span>
            </template>
            <template v-else-if="isCrossDatabase">
              {{
                t("workload.database.restore.crossWarning", {
                  target: selectedTarget?.name,
                  source: sourceDatabase.name,
                })
              }}
            </template>
            <template v-else>
              {{
                t("workload.database.restore.sameWarning", {
                  name: sourceDatabase.name,
                })
              }}
            </template>
          </span>
        </p>
      </div>

      <DialogFooter>
        <Button
          type="button"
          size="sm"
          variant="outline"
          :disabled="restoring"
          @click="open = false"
        >
          {{ t("workload.actions.cancel") }}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          :disabled="!canRestore"
          @click="handleRestore"
        >
          <Icon
            v-if="restoring"
            name="lucide:loader-2"
            class="mr-2 h-3.5 w-3.5 animate-spin"
          />
          <Icon v-else name="lucide:rotate-ccw" class="mr-2 h-3.5 w-3.5" />
          {{
            isCrossDatabase
              ? t("workload.database.restore.intoTarget")
              : t("workload.database.restore.restore")
          }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
