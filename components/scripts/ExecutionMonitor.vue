<script setup lang="ts">
import { parseAnsi } from "~/utils/ansi";
import { toast } from "vue-sonner";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Badge } from "~/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useScriptExecution } from "~/composables/useScriptExecution";

interface Execution {
  id: number;
  script_id: string;
  server_id: string;
  server_name: string;
  batch_id: string;
  run_as: "root" | "local";
  status: "pending" | "running" | "finished" | "failed";
  exit_code: number | null;
  output: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

interface Props {
  scriptId: string;
  scriptName: string;
  batchId: string;
  serverIds: string[];
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });
const { t } = useI18n();

const { connectExecution, disconnectAll } = useScriptExecution();

const executions = ref<Map<string, Execution>>(new Map());
const activeServerId = ref<string>("");
const isLoading = ref(true);
const outputRefs = ref<Map<string, string>>(new Map());

let pollTimer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
const connectedExecutions = new Set<number>();
const loadFailed = ref(false);

// REST snapshots recover missed socket messages and disconnected browsers.
const refreshExecutions = async (currentGeneration: number) => {
  try {
    const response = await $api<{ data: Execution[] }>(
      `/scripts/${props.scriptId}/executions`,
      { params: { batch_id: props.batchId } },
    );
    if (!open.value || currentGeneration !== generation) return;
    loadFailed.value = false;
    for (const exec of response.data.filter(
      (item) => item.batch_id === props.batchId,
    )) {
      const previous = executions.value.get(exec.server_id);
      const terminal = exec.status === "finished" || exec.status === "failed";
      if (
        !terminal &&
        (previous?.status === "finished" || previous?.status === "failed")
      )
        continue;
      executions.value.set(exec.server_id, exec);
      const output = outputRefs.value.get(exec.server_id) || "";
      if (terminal || (exec.output || "").length >= output.length) {
        outputRefs.value.set(exec.server_id, exec.output || "");
      }
      if (!terminal && !connectedExecutions.has(exec.id)) {
        connectedExecutions.add(exec.id);
        try {
          connectExecution(
            exec.id,
            exec.server_id,
            exec.server_name,
            (transcript) => {
              if (!open.value || currentGeneration !== generation) return;
              if (
                transcript.length >=
                (outputRefs.value.get(exec.server_id)?.length || 0)
              ) {
                outputRefs.value.set(exec.server_id, transcript);
              }
            },
            (status, exitCode) => {
              if (!open.value || currentGeneration !== generation) return;
              const current = executions.value.get(exec.server_id);
              if (!current) return;
              if (
                (current.status === "finished" ||
                  current.status === "failed") &&
                (status === "pending" || status === "running")
              )
                return;
              current.status = status as Execution["status"];
              if (exitCode !== undefined) current.exit_code = exitCode;
              if (status === "finished" || status === "failed")
                current.finished_at = new Date().toISOString();
              executions.value.set(exec.server_id, { ...current });
            },
          );
        } catch {
          /* REST polling still observes the worker. */
        }
      }
    }
  } catch {
    if (currentGeneration === generation) loadFailed.value = true;
  } finally {
    if (currentGeneration === generation && open.value) {
      isLoading.value = false;
      // One final REST snapshot is required after the socket reports completion.
      const persistedComplete =
        !loadFailed.value &&
        executions.value.size > 0 &&
        [...executions.value.values()].every(
          (exec) =>
            (exec.status === "finished" || exec.status === "failed") &&
            (exec.output || "") === getOutput(exec.server_id),
        );
      if (!persistedComplete)
        pollTimer = setTimeout(
          () => refreshExecutions(currentGeneration),
          2000,
        );
    }
  }
};

// Get execution for a server
const getExecution = (serverId: string) => {
  return executions.value.get(serverId);
};

// Get output for a server
const getOutput = (serverId: string) => {
  return (
    outputRefs.value.get(serverId) ||
    executions.value.get(serverId)?.output ||
    ""
  );
};

const getStatusBadge = (status: string) => {
  switch (status) {
    case "pending":
      return {
        variant: "secondary" as const,
        label: t("operations.scripts.common.status.pending"),
        class: "",
      };
    case "running":
      return {
        variant: "default" as const,
        label: t("operations.scripts.common.status.running"),
        class: "animate-pulse",
      };
    case "finished":
      return {
        variant: "success" as const,
        label: t("operations.scripts.common.status.finished"),
        class: "",
      };
    case "failed":
      return {
        variant: "destructive" as const,
        label: t("operations.scripts.common.status.failed"),
        class: "",
      };
    default:
      return { variant: "secondary" as const, label: status, class: "" };
  }
};

const getStatusDot = (status: string) => {
  switch (status) {
    case "pending":
      return "bg-yellow-500";
    case "running":
      return "bg-blue-500 animate-pulse";
    case "finished":
      return "bg-green-500";
    case "failed":
      return "bg-red-500";
    default:
      return "bg-gray-500";
  }
};

const allCompleted = computed(() => {
  if (executions.value.size === 0) return false;
  return Array.from(executions.value.values()).every(
    (e) => e.status === "finished" || e.status === "failed",
  );
});

const handleCopy = async (serverId: string) => {
  try {
    const plainText = getOutput(serverId).replace(/\x1b\[[0-9;]*m/g, "");
    await navigator.clipboard.writeText(plainText);
    toast.success(t("operations.scripts.monitor.copied"));
  } catch {
    toast.error(t("operations.scripts.monitor.copyError"));
  }
};

const stopObserving = () => {
  generation++;
  clearTimeout(pollTimer);
  disconnectAll();
  connectedExecutions.clear();
};
watch(
  open,
  (isOpen) => {
    stopObserving();
    if (isOpen) {
      isLoading.value = true;
      loadFailed.value = false;
      executions.value.clear();
      outputRefs.value.clear();
      activeServerId.value = props.serverIds[0] || "";
      void refreshExecutions(generation);
    }
  },
  { immediate: true },
);
onUnmounted(stopObserving);
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      class="!inset-0 flex !h-full !w-full flex-col overflow-hidden !border-0 sm:!inset-y-auto sm:!left-auto sm:!top-16 sm:!right-3 sm:!bottom-4 sm:!h-auto sm:!w-full sm:!max-w-4xl sm:!rounded-lg sm:!border"
      :show-close="true"
    >
      <SheetHeader class="flex-shrink-0 pb-4">
        <div class="flex items-center justify-between">
          <SheetTitle>{{ scriptName }}</SheetTitle>
          <div class="flex items-center gap-2">
            <Badge
              v-if="allCompleted"
              :variant="
                [...executions.values()].some(
                  (execution) => execution.status === 'failed',
                )
                  ? 'destructive'
                  : 'success'
              "
            >
              {{ t("operations.scripts.common.status.complete") }}
            </Badge>
            <Badge v-else variant="secondary" class="animate-pulse">
              {{ t("operations.scripts.common.status.running") }}
            </Badge>
          </div>
        </div>
      </SheetHeader>

      <p class="mb-3 text-xs text-muted-foreground">
        {{ t("operations.scripts.monitor.backgroundHint") }}
      </p>
      <p v-if="loadFailed" role="status" class="mb-3 text-sm text-amber-600">
        {{ t("operations.scripts.monitor.retrying") }}
      </p>
      <div v-if="isLoading" class="flex flex-1 items-center justify-center">
        <Icon
          name="lucide:loader-2"
          class="h-8 w-8 animate-spin text-muted-foreground"
        />
      </div>

      <template v-else>
        <!-- Server tabs for multiple servers -->
        <Tabs
          v-if="serverIds.length > 1"
          v-model="activeServerId"
          class="flex min-h-0 flex-1 flex-col"
        >
          <TabsList class="w-full justify-start overflow-x-auto">
            <TabsTrigger
              v-for="serverId in serverIds"
              :key="serverId"
              :value="serverId"
              class="flex items-center gap-2"
            >
              <span
                class="h-2 w-2 rounded-full"
                :class="
                  getStatusDot(getExecution(serverId)?.status || 'pending')
                "
              />
              {{ getExecution(serverId)?.server_name || serverId }}
            </TabsTrigger>
          </TabsList>

          <TabsContent
            v-for="serverId in serverIds"
            :key="serverId"
            :value="serverId"
            class="mt-4 min-h-0 flex-1"
          >
            <div class="flex h-full flex-col gap-2">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <Badge
                    :variant="
                      getStatusBadge(
                        getExecution(serverId)?.status || 'pending',
                      ).variant
                    "
                  >
                    {{
                      getStatusBadge(
                        getExecution(serverId)?.status || "pending",
                      ).label
                    }}
                  </Badge>
                  <span
                    v-if="
                      getExecution(serverId)?.exit_code !== null &&
                      getExecution(serverId)?.exit_code !== undefined
                    "
                    class="text-xs text-muted-foreground"
                  >
                    {{
                      t("operations.scripts.monitor.exitCode", {
                        code: getExecution(serverId)?.exit_code,
                      })
                    }}
                  </span>
                </div>
                <Button variant="ghost" size="sm" @click="handleCopy(serverId)">
                  <Icon name="lucide:copy" class="mr-2 h-4 w-4" />
                  {{ t("operations.scripts.common.copy") }}
                </Button>
              </div>

              <div
                class="min-h-0 flex-1 overflow-hidden rounded-lg bg-zinc-950"
              >
                <ScrollArea class="h-full p-4">
                  <pre
                    class="whitespace-pre-wrap break-words font-mono text-sm text-zinc-100"
                  ><template
                    v-for="(part, index) in parseAnsi(getOutput(serverId))"
                    :key="index"
                  ><span :style="part.style">{{ part.text }}</span></template><span
                    v-if="getExecution(serverId)?.status === 'running'"
                    class="inline-block h-4 w-2 animate-pulse bg-zinc-100"
                  /></pre>
                </ScrollArea>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        <!-- Single server view -->
        <div v-else class="flex min-h-0 flex-1 flex-col gap-2">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <Badge
                :variant="
                  getStatusBadge(
                    getExecution(activeServerId)?.status || 'pending',
                  ).variant
                "
              >
                {{
                  getStatusBadge(
                    getExecution(activeServerId)?.status || "pending",
                  ).label
                }}
              </Badge>
              <span
                v-if="
                  getExecution(activeServerId)?.exit_code !== null &&
                  getExecution(activeServerId)?.exit_code !== undefined
                "
                class="text-xs text-muted-foreground"
              >
                {{
                  t("operations.scripts.monitor.exitCode", {
                    code: getExecution(activeServerId)?.exit_code,
                  })
                }}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              @click="handleCopy(activeServerId)"
            >
              <Icon name="lucide:copy" class="mr-2 h-4 w-4" />
              {{ t("operations.scripts.common.copy") }}
            </Button>
          </div>

          <div class="min-h-0 flex-1 overflow-hidden rounded-lg bg-zinc-950">
            <ScrollArea class="h-full p-4">
              <pre
                class="whitespace-pre-wrap break-words font-mono text-sm text-zinc-100"
              ><template
                v-for="(part, index) in parseAnsi(getOutput(activeServerId))"
                :key="index"
              ><span :style="part.style">{{ part.text }}</span></template><span
                v-if="getExecution(activeServerId)?.status === 'running'"
                class="inline-block h-4 w-2 animate-pulse bg-zinc-100"
              /></pre>
            </ScrollArea>
          </div>
        </div>
      </template>
    </SheetContent>
  </Sheet>
</template>
