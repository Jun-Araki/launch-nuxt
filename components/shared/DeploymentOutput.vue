<script setup lang="ts">
import {
  Check,
  ChevronRight,
  Copy,
  LoaderCircle,
  Search,
} from "lucide-vue-next";
import { useClipboard } from "@vueuse/core";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  readDeploymentLog,
  type DeploymentLogLine,
} from "~/utils/deploymentLog";

const props = defineProps<{
  raw: string;
  status: string;
  error: string;
  waiting: boolean;
}>();
defineEmits<{ retry: [] }>();
const { t } = useI18n();
const view = ref<"steps" | "full">("steps");
const views = ["steps", "full"] as const;
const search = ref("");
const query = computed(() => search.value.trim().toLowerCase());
const log = computed(() => readDeploymentLog(props.raw, props.status));
const matches = (text: string) => text.toLowerCase().includes(query.value);
const matchingLines = (lines: DeploymentLogLine[]) =>
  query.value ? lines.filter((line) => matches(line.text)) : lines;
const preamble = computed(() => matchingLines(log.value.preamble));
const transcript = computed(() => matchingLines(log.value.lines));
const sections = computed(() =>
  log.value.steps.flatMap((step) => {
    const titleMatches = matches(step.title);
    const lines = titleMatches ? step.lines : matchingLines(step.lines);
    return titleMatches || lines.length ? [{ step, lines }] : [];
  }),
);

// Explicit choices survive incoming output. An untouched section opens when
// its heading arrives and folds when the next heading starts.
const overrides = reactive(new Map<string, boolean>());
const last = computed(() => log.value.steps.at(-1)?.id);
function isOpen(id: string) {
  return overrides.get(id) ?? (Boolean(query.value) || id === last.value);
}
watch(query, () => overrides.clear());
const { copy, copied } = useClipboard({ legacy: true });
function copyTranscript() {
  return copy(log.value.lines.map((line) => line.raw).join("\n"));
}
const hasResults = computed(() =>
  view.value === "full"
    ? transcript.value.length
    : preamble.value.length || sections.value.length,
);
</script>
<template>
  <section class="min-w-0 space-y-3 py-4">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div class="flex items-center gap-1">
        <div
          role="group"
          :aria-label="t('site.deploymentLogs.viewLabel')"
          class="inline-flex items-center rounded-md border bg-muted/50 p-1"
        >
          <button
            v-for="option in views"
            :key="option"
            type="button"
            :aria-pressed="view === option"
            class="rounded px-3 py-1 text-sm font-medium focus-visible:outline-ring"
            :class="
              view === option
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="view = option"
          >
            {{
              t(
                option === "steps"
                  ? "site.deploymentLogs.stepsTab"
                  : "site.deploymentLogs.full",
              )
            }}
          </button>
        </div>
        <SharedDeploymentStepHelp />
      </div>
      <div
        class="flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none"
      >
        <label class="relative min-w-32 flex-1 sm:flex-none"
          ><Search
            aria-hidden="true"
            class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            v-model="search"
            :aria-label="t('site.deploymentLogs.find')"
            :placeholder="t('site.deploymentLogs.find')"
            class="h-9 w-full pl-8 sm:w-52"
        /></label>
        <Button
          size="sm"
          variant="outline"
          class="h-9"
          :disabled="!log.lines.length"
          @click="copyTranscript"
        >
          <component :is="copied ? Check : Copy" class="size-4" />{{
            t(copied ? "site.common.copied" : "site.common.copy")
          }}
        </Button>
      </div>
    </div>
    <div
      v-if="error"
      role="alert"
      class="flex flex-wrap items-center gap-2 text-sm text-destructive"
    >
      {{ error }}
      <Button size="sm" variant="outline" @click="$emit('retry')">{{
        t("server.provisionStatus.tryAgain")
      }}</Button>
    </div>
    <div
      v-if="hasResults || !error"
      class="min-w-0 divide-y overflow-hidden rounded-lg border bg-card"
    >
      <div
        v-if="!hasResults"
        role="status"
        class="p-4 text-sm text-muted-foreground"
      >
        {{
          t(
            query
              ? "site.deploymentLogs.noMatches"
              : waiting
                ? "server.logViewer.connecting"
                : "server.logViewer.empty",
          )
        }}
      </div>
      <div v-else-if="view === 'full'" key="full" class="py-3">
        <SharedDeploymentLogLines
          :lines="transcript"
          :label="t('site.deploymentLogs.full')"
          :live="!query && !!log.activeStepId"
        />
      </div>
      <template v-else>
        <div v-if="preamble.length" class="py-3">
          <SharedDeploymentLogLines
            :lines="preamble"
            :label="t('site.deploymentLogs.output')"
            :live="!query && !sections.length && status === 'running'"
          />
        </div>
        <div v-for="{ step, lines } in sections" :key="step.id">
          <button
            type="button"
            :aria-expanded="isOpen(step.id)"
            :aria-controls="'step-output-' + step.id"
            class="flex min-h-12 w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/50 focus-visible:outline-ring sm:px-4"
            :class="log.activeStepId === step.id ? 'bg-amber-500/5' : ''"
            @click="overrides.set(step.id, !isOpen(step.id))"
          >
            <ChevronRight
              aria-hidden="true"
              class="size-4 shrink-0 text-muted-foreground"
              :class="{ 'rotate-90': isOpen(step.id) }"
            />
            <strong class="min-w-0 flex-1 break-words text-sm font-bold">{{
              step.title
            }}</strong>
            <span
              v-if="log.activeStepId === step.id"
              class="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"
            >
              <LoaderCircle class="size-3.5 motion-safe:animate-spin" />{{
                t("site.deploymentLogs.states.running")
              }}
            </span>
            <span v-else class="text-xs tabular-nums text-muted-foreground">{{
              t("site.deploymentLogs.lineCount", step.lines.length)
            }}</span>
          </button>
          <div
            :id="'step-output-' + step.id"
            v-show="isOpen(step.id)"
            class="border-t bg-muted/20 py-2"
          >
            <SharedDeploymentLogLines
              v-if="isOpen(step.id) && lines.length"
              :lines="lines"
              :label="step.title"
              :live="log.activeStepId === step.id && !query"
            />
            <p
              v-else-if="!lines.length"
              class="px-4 py-1 text-sm text-muted-foreground"
            >
              {{
                t(
                  log.activeStepId === step.id
                    ? "site.deploymentLogs.waitingOutput"
                    : "server.logViewer.empty",
                )
              }}
            </p>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>
