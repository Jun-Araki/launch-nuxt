<script setup lang="ts">
import { toast } from "vue-sonner";
import { useScripts, type SavedScript } from "~/composables/useScripts";

definePageMeta({ layout: "default", middleware: "auth" });
const { t } = useI18n();
useHead({ title: () => t("operations.scripts.list.pageTitle") });
const {
  scripts,
  isLoading,
  loadError,
  search,
  filteredScripts,
  fetchScripts,
  canEdit: isScriptOwner,
} = useScripts();
const { canEdit, canDelete } = useCan();
const selectedScript = ref<SavedScript | null>(null);
// The run target persists after the picker closes so the output stays mounted.
const runTarget = ref<SavedScript | null>(null);
const isEditDialogOpen = ref(false);
const isRunDialogOpen = ref(false);
const isHistoryDialogOpen = ref(false);
const confirmationDialog = ref<InstanceType<
  typeof import("~/components/shared/ConfirmationDialog.vue").default
> | null>(null);
const { user } = useAuth();
watch(
  () => [user.value?.id, user.value?.current_team_id],
  () => {
    selectedScript.value = null;
    runTarget.value = null;
    isEditDialogOpen.value = false;
    isRunDialogOpen.value = false;
    isHistoryDialogOpen.value = false;
  },
);
const editScript = (script: SavedScript) => {
  selectedScript.value = script;
  isEditDialogOpen.value = true;
};
const runScript = (script: SavedScript) => {
  runTarget.value = script;
  isRunDialogOpen.value = true;
};
const viewHistory = (script: SavedScript) => {
  selectedScript.value = script;
  isHistoryDialogOpen.value = true;
};
const deleteScript = async (script: SavedScript) => {
  const result = await confirmationDialog.value?.show({
    title: t("operations.scripts.list.deleteConfirmationTitle"),
    description: t("operations.scripts.list.deleteDescription", {
      name: script.name,
    }),
    confirmText: t("operations.scripts.common.delete"),
    cancelText: t("operations.scripts.common.cancel"),
    destructive: true,
  });
  if (!result?.ok) return;
  try {
    await $api(`/scripts/${script.id}`, { method: "DELETE" });
    scripts.value = scripts.value.filter((item) => item.id !== script.id);
    toast.success(t("operations.scripts.list.deleted"));
  } catch (error: unknown) {
    const err = error as { data?: { message?: string } };
    toast.error(err.data?.message || t("operations.scripts.list.deleteError"));
  }
};
onMounted(fetchScripts);
</script>

<template>
  <div class="space-y-6 pb-10">
    <SharedConfirmationDialog ref="confirmationDialog" />
    <ScriptsCreateScript
      v-if="selectedScript && isEditDialogOpen"
      v-model:open="isEditDialogOpen"
      :script="selectedScript"
      hide-trigger
      @updated="fetchScripts"
    />
    <ScriptsRunScript
      v-if="runTarget"
      :key="runTarget.id"
      v-model:open="isRunDialogOpen"
      :script="runTarget"
    />
    <ScriptsExecutionHistory
      v-if="selectedScript && isHistoryDialogOpen"
      v-model:open="isHistoryDialogOpen"
      :script="selectedScript"
    />

    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="max-w-2xl space-y-1">
        <h1 class="text-xl font-semibold tracking-tight">
          {{ t("operations.scripts.common.scripts") }}
        </h1>
        <p class="text-sm leading-relaxed text-muted-foreground">
          {{ t("operations.scripts.list.description") }}
        </p>
      </div>
      <ScriptsCreateScript v-if="canEdit" @created="fetchScripts" />
    </div>

    <div class="grid gap-3 rounded-lg border bg-muted/30 p-4 sm:grid-cols-3">
      <div
        v-for="usage in ['manual', 'provision', 'schedule']"
        :key="usage"
        class="flex items-start gap-2.5 text-sm"
      >
        <Icon
          :name="
            usage === 'manual'
              ? 'lucide:play'
              : usage === 'provision'
                ? 'lucide:server-cog'
                : 'lucide:clock'
          "
          class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
        />
        <div>
          <p class="font-medium">
            {{ t(`operations.scripts.list.${usage}Title`) }}
          </p>
          <p class="mt-1 text-xs leading-relaxed text-muted-foreground">
            {{ t(`operations.scripts.list.${usage}Hint`) }}
          </p>
        </div>
      </div>
    </div>

    <div class="relative max-w-md">
      <Icon
        name="lucide:search"
        class="absolute left-3 top-3 h-4 w-4 text-muted-foreground"
      />
      <Input
        v-model="search"
        class="pl-9"
        :placeholder="t('operations.scripts.list.search')"
        :aria-label="t('operations.scripts.list.search')"
      />
    </div>
    <div
      v-if="loadError"
      role="alert"
      class="flex items-center justify-between rounded-lg border border-destructive/30 p-4 text-sm"
    >
      <p>{{ t("operations.scripts.list.loadError") }}</p>
      <Button variant="outline" @click="fetchScripts">{{
        t("operations.scripts.common.retry")
      }}</Button>
    </div>
    <div v-else-if="isLoading" class="flex justify-center py-12">
      <Icon
        name="lucide:loader-2"
        class="h-6 w-6 animate-spin text-muted-foreground"
      />
    </div>
    <div
      v-else-if="filteredScripts.length === 0"
      class="rounded-lg border border-dashed px-6 py-16 text-center"
    >
      <Icon
        name="lucide:scroll-text"
        class="mx-auto h-9 w-9 text-muted-foreground"
      />
      <p class="mt-4 font-medium">
        {{
          t(
            search
              ? "operations.scripts.list.noMatches"
              : "operations.scripts.list.emptyTitle",
          )
        }}
      </p>
      <p class="mt-2 text-sm text-muted-foreground">
        {{
          t(
            search
              ? "operations.scripts.list.searchHint"
              : "operations.scripts.list.emptyDescription",
          )
        }}
      </p>
    </div>
    <div v-else class="grid gap-4 lg:grid-cols-2">
      <article
        v-for="script in filteredScripts"
        :key="script.id"
        class="min-w-0 rounded-lg border bg-card p-4"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="truncate font-semibold" :title="script.name">
              {{ script.name }}
            </h2>
            <div class="mt-2 flex flex-wrap gap-2">
              <Badge variant="outline">{{
                t(
                  script.team_id
                    ? "operations.scripts.common.team"
                    : "operations.scripts.common.personal",
                )
              }}</Badge
              ><Badge variant="secondary">{{
                t(
                  script.run_as === "root"
                    ? "operations.scripts.common.root"
                    : "operations.scripts.common.captain",
                )
              }}</Badge>
            </div>
          </div>
          <Button v-if="canEdit" size="sm" @click="runScript(script)"
            ><Icon name="lucide:play" class="mr-1.5 h-3.5 w-3.5" />{{
              t("operations.scripts.list.runTitle")
            }}</Button
          >
        </div>
        <pre
          class="mt-4 h-24 overflow-hidden whitespace-pre-wrap break-all rounded-md bg-muted/40 p-3 font-mono text-xs leading-relaxed text-muted-foreground"
          >{{ script.content.split("\n").slice(0, 5).join("\n") }}</pre
        >
        <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs text-muted-foreground"
            ><SharedDateTooltip :date="script.updated_at || script.created_at"
          /></span>
          <div class="flex items-center gap-1">
            <Button variant="ghost" size="sm" @click="viewHistory(script)"
              ><Icon name="lucide:history" class="mr-1.5 h-3.5 w-3.5" />{{
                t("operations.scripts.list.historyTitle")
              }}</Button
            >
            <Button
              v-if="canEdit && isScriptOwner(script)"
              variant="ghost"
              size="sm"
              @click="editScript(script)"
              ><Icon name="lucide:pencil" class="mr-1.5 h-3.5 w-3.5" />{{
                t("operations.scripts.list.editTitle")
              }}</Button
            >
            <Button
              v-if="canDelete && isScriptOwner(script)"
              variant="ghost"
              size="icon-sm"
              :aria-label="t('operations.scripts.list.deleteTitle')"
              @click="deleteScript(script)"
              ><Icon name="lucide:trash-2" class="h-3.5 w-3.5"
            /></Button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
