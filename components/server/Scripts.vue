<script setup lang="ts">
import type { Server } from "~/types";
import {
  useScripts,
  isScriptServerReady,
  type SavedScript,
} from "~/composables/useScripts";

const props = defineProps<{ server: Server }>();
const { t } = useI18n();
const { canEdit } = useCan();
const ready = computed(() => isScriptServerReady(props.server));
const localePath = useLocalePath();
const { scripts, isLoading, loadError, search, filteredScripts, fetchScripts } =
  useScripts();
const runTarget = ref<SavedScript | null>(null);
const runOpen = ref(false);
const scheduleTarget = ref<SavedScript | null>(null);
const scheduleOpen = ref(false);
const historyTarget = ref<SavedScript | null>(null);
const historyOpen = ref(false);
const run = (script: SavedScript) => {
  runTarget.value = script;
  runOpen.value = true;
};
const schedule = (script: SavedScript) => {
  scheduleTarget.value = script;
  scheduleOpen.value = true;
};
const history = (script: SavedScript) => {
  historyTarget.value = script;
  historyOpen.value = true;
};
const created = async (script: SavedScript) => {
  await fetchScripts();
  run(script);
};
onMounted(fetchScripts);
watch(
  () => props.server.id,
  () => {
    runTarget.value = null;
    scheduleTarget.value = null;
    historyTarget.value = null;
    void fetchScripts();
  },
);
</script>

<template>
  <div class="space-y-5">
    <ScriptsRunScript
      v-if="runTarget"
      :key="`${server.id}-${runTarget.id}`"
      v-model:open="runOpen"
      :script="runTarget"
      :server="server"
    />
    <ServerCreateScheduler
      v-if="scheduleTarget"
      v-model:open="scheduleOpen"
      :server="server"
      :script-id="scheduleTarget.id"
      hide-trigger
    />
    <ScriptsExecutionHistory
      v-if="historyTarget && historyOpen"
      v-model:open="historyOpen"
      :script="historyTarget"
      :server-id="server.id"
    />
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="max-w-2xl space-y-1">
        <h2 class="text-lg font-semibold">
          {{ t("operations.scripts.server.title") }}
        </h2>
        <p class="text-sm text-muted-foreground">
          {{
            t("operations.scripts.server.description", { name: server.name })
          }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ t("operations.scripts.server.libraryHint") }}
        </p>
      </div>
      <ScriptsCreateScript v-if="canEdit" @created="created" />
    </div>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <Input
        v-model="search"
        class="max-w-sm"
        :placeholder="t('operations.scripts.list.search')"
        :aria-label="t('operations.scripts.list.search')"
      />
      <NuxtLink
        :to="localePath('/scripts')"
        class="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >{{ t("operations.scripts.server.openLibrary")
        }}<Icon name="lucide:arrow-up-right" class="h-4 w-4"
      /></NuxtLink>
    </div>
    <p
      v-if="!ready"
      class="rounded-lg border p-3 text-sm text-muted-foreground"
    >
      {{ t("operations.scripts.server.disconnected") }}
    </p>
    <div
      v-if="loadError"
      class="flex items-center justify-between rounded-lg border p-4 text-sm"
    >
      <span>{{ t("operations.scripts.list.loadError") }}</span
      ><Button variant="outline" @click="fetchScripts">{{
        t("operations.scripts.common.retry")
      }}</Button>
    </div>
    <div v-else-if="isLoading" class="flex justify-center py-12">
      <Icon name="lucide:loader-2" class="h-6 w-6 animate-spin" />
    </div>
    <div
      v-else-if="filteredScripts.length === 0"
      class="rounded-lg border border-dashed p-12 text-center text-sm text-muted-foreground"
    >
      {{
        t(
          scripts.length
            ? "operations.scripts.list.noMatches"
            : "operations.scripts.server.empty",
        )
      }}
    </div>
    <div v-else class="divide-y rounded-lg border">
      <div
        v-for="script in filteredScripts"
        :key="script.id"
        class="flex flex-wrap items-center justify-between gap-3 p-4"
      >
        <div class="min-w-0">
          <p class="truncate text-sm font-medium">{{ script.name }}</p>
          <p class="mt-1 text-xs text-muted-foreground">
            {{
              t(
                script.team_id
                  ? "operations.scripts.common.team"
                  : "operations.scripts.common.personal",
              )
            }}
            ·
            {{
              t(
                script.run_as === "root"
                  ? "operations.scripts.common.root"
                  : "operations.scripts.common.captain",
              )
            }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" @click="history(script)"
            ><Icon name="lucide:history" class="mr-1.5 h-3.5 w-3.5" />{{
              t("operations.scripts.list.historyTitle")
            }}</Button
          >
          <Button
            v-if="canEdit"
            variant="outline"
            size="sm"
            :disabled="!ready"
            @click="schedule(script)"
            ><Icon name="lucide:clock" class="mr-1.5 h-3.5 w-3.5" />{{
              t("operations.scripts.server.schedule")
            }}</Button
          >
          <Button
            v-if="canEdit"
            size="sm"
            :disabled="!ready"
            @click="run(script)"
            ><Icon name="lucide:play" class="mr-1.5 h-3.5 w-3.5" />{{
              t("operations.scripts.list.runTitle")
            }}</Button
          >
        </div>
      </div>
    </div>
  </div>
</template>
