<script setup lang="ts">
import { ChevronDown, FileText } from "lucide-vue-next";
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { toast } from "vue-sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useCan } from "~/composables/useCan";
import SharedConfirmationDialog from "~/components/shared/ConfirmationDialog.vue";

interface RawEntry {
  offset: number;
  raw: string;
  truncated?: boolean;
}

interface LogPage {
  files: string[];
  file: string;
  entries: RawEntry[];
  next_cursor?: string;
  revision?: string;
  unchanged?: boolean;
}

const levels = [
  "DEBUG",
  "INFO",
  "NOTICE",
  "WARNING",
  "ERROR",
  "CRITICAL",
  "ALERT",
  "EMERGENCY",
];
const selectClass =
  "h-9 max-w-full appearance-none rounded-md border border-input bg-background pl-3 pr-9 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const selectChevronClass =
  "pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground";

const props = defineProps<{ serverId: string; siteId: string }>();
const { t } = useI18n();
const { canDelete } = useCan();
const endpoint = `/servers/${props.serverId}/sites/${props.siteId}/logs/laravel`;
const confirmation = ref<InstanceType<typeof SharedConfirmationDialog> | null>(
  null,
);
const files = ref<string[]>([]);
const file = ref("");
const entries = shallowRef<RawEntry[]>([]);
const nextCursor = ref("");
const search = ref("");
const levelFilter = ref("");
const loadingMode = ref<"latest" | "older" | null>("latest");
const loading = computed(() => loadingMode.value !== null);
const initialLoad = ref(true);
const waitingForEntries = computed(
  () => loading.value && !entries.value.length,
);
const clearing = ref(false);
const olderLoaded = ref(false);
const error = ref("");
const viewport = ref<HTMLElement | null>(null);
let request: AbortController | undefined;
let pollTimer: ReturnType<typeof setInterval> | undefined;
let selectedFile = "";
let revision = "";
let disposed = false;

function parseEntry(entry: RawEntry) {
  const firstLine = (entry.raw.split("\n", 1)[0] ?? "").replace(/\r$/, "");
  const header = firstLine.match(/^\[([^\]]+)\] (\S+)\.([A-Z]+):[ \t]?(.*)$/i);
  if (header) {
    return {
      ...entry,
      timestamp: header[1],
      channel: header[2],
      level: header[3].toUpperCase(),
      message: header[4],
    };
  }
  if (firstLine.startsWith('{"message":')) {
    try {
      const record = JSON.parse(firstLine);
      if (typeof record.message === "string") {
        return {
          ...entry,
          timestamp: typeof record.datetime === "string" ? record.datetime : "",
          channel: typeof record.channel === "string" ? record.channel : "",
          level: typeof record.level_name === "string" ? record.level_name : "",
          message: record.message,
        };
      }
    } catch {
      // Keep custom or incomplete records available as raw text.
    }
  }
  return {
    ...entry,
    timestamp: "",
    channel: "",
    level: "",
    message: firstLine,
  };
}

const parsedEntries = computed(() => {
  return entries.value
    .map(parseEntry)
    .map((entry) => {
      // Laravel's default formatter writes the site's local clock without an offset.
      // Use a consistent basis for sorting those values and display the original text.
      const date = entry.timestamp.replace(" ", "T").replace(",", ".");
      const time = Date.parse(
        /[Zz]$|[+-]\d{2}:?\d{2}$/.test(date) ? date : `${date}Z`,
      );
      return { ...entry, time: Number.isFinite(time) ? time : -Infinity };
    })
    .sort((a, b) => b.time - a.time || b.offset - a.offset);
});
const visibleEntries = computed(() => {
  const term = search.value.trim().toLowerCase();
  return parsedEntries.value.filter(
    (entry) =>
      (!levelFilter.value || entry.level === levelFilter.value) &&
      (!term || entry.raw.toLowerCase().includes(term)),
  );
});

const levelColor = (level: string) => {
  if (["ERROR", "CRITICAL", "ALERT", "EMERGENCY"].includes(level)) {
    return "bg-red-500/10 text-red-700 dark:text-red-300";
  }
  if (level === "WARNING")
    return "bg-amber-500/10 text-amber-800 dark:text-amber-300";
  return "bg-muted text-muted-foreground";
};

async function loadLogs(
  mode: "latest" | "older" | "poll" = "latest",
  selected = mode === "older" ? file.value : selectedFile,
) {
  const cursor = mode === "older" ? nextCursor.value : "";
  request?.abort();
  const controller = new AbortController();
  request = controller;
  loadingMode.value = mode === "poll" ? null : mode;
  if (mode !== "poll") error.value = "";

  try {
    const { data } = await $api<{ data: LogPage }>(endpoint, {
      query: {
        ...(selected && { file: selected }),
        ...(cursor && { cursor }),
        ...(mode === "poll" && revision && { revision }),
      },
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    files.value = data.files;
    if (data.unchanged) return;
    file.value = data.file;
    entries.value =
      mode === "older" ? [...entries.value, ...data.entries] : data.entries;
    nextCursor.value = data.next_cursor ?? "";
    olderLoaded.value = mode === "older";
    revision = data.revision ?? "";
  } catch (failure: unknown) {
    if (controller.signal.aborted) return;
    const response = failure as { status?: number; statusCode?: number } | null;
    const status = response?.status ?? response?.statusCode;
    if (status === 404 && selected && mode !== "older") {
      selectedFile = "";
      return loadLogs("latest", "");
    }
    if (mode === "poll") return;
    error.value = status === 409 ? "changed" : "loadFailed";
  } finally {
    if (request === controller) {
      loadingMode.value = null;
      request = undefined;
    }
  }
}

function selectFile(event: Event) {
  selectedFile = (event.target as HTMLSelectElement).value;
  file.value = selectedFile;
  entries.value = [];
  nextCursor.value = "";
  refresh();
}

function refresh() {
  if (viewport.value) viewport.value.scrollTop = 0;
  void loadLogs();
}

async function clearLog() {
  if (!canDelete.value || !file.value || clearing.value || !confirmation.value)
    return;
  const selected = file.value;
  clearing.value = true;
  try {
    const { ok } = await confirmation.value.show({
      title: t("site.laravelLogs.clearTitle"),
      description: t("site.laravelLogs.clearDescription", { file: selected }),
      confirmText: t("site.laravelLogs.clear"),
      destructive: true,
    });
    if (!ok || disposed) return;

    await $api(`${endpoint}/${encodeURIComponent(selected)}`, {
      method: "DELETE",
    });
    toast.success(t("site.laravelLogs.cleared"));
    if (disposed) return;
    entries.value = [];
    nextCursor.value = "";
    await loadLogs("latest", selected);
  } catch {
    toast.error(t("site.laravelLogs.clearFailed"));
  } finally {
    clearing.value = false;
  }
}

function downloadLogs() {
  const content = visibleEntries.value
    .map(({ raw }) => (raw.endsWith("\n") ? raw : `${raw}\n`))
    .join("");
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.value;
  link.click();
  URL.revokeObjectURL(url);
}

onMounted(async () => {
  pollTimer = setInterval(() => {
    if (
      !document.hidden &&
      !request &&
      !clearing.value &&
      !olderLoaded.value &&
      !error.value
    ) {
      void loadLogs("poll");
    }
  }, 10_000);
  await loadLogs();
  initialLoad.value = false;
});

onUnmounted(() => {
  disposed = true;
  request?.abort();
  clearInterval(pollTimer);
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-3">
    <template v-if="!initialLoad">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div v-if="files.length" class="relative min-w-0 max-w-full">
          <select
            :value="file"
            :aria-label="t('site.laravelLogs.file')"
            :disabled="clearing"
            :class="selectClass"
            class="font-mono"
            @change="selectFile"
          >
            <option v-if="!file" value="" disabled>
              {{ t("site.laravelLogs.file") }}
            </option>
            <option v-for="name in files" :key="name" :value="name">
              {{ name }}
            </option>
          </select>
          <ChevronDown :class="selectChevronClass" aria-hidden="true" />
        </div>
        <div class="ml-auto flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="loading || clearing"
            @click="refresh"
          >
            <Icon name="lucide:refresh-cw" />
            {{
              t(
                loadingMode === "latest"
                  ? "site.laravelLogs.refreshing"
                  : "site.laravelLogs.refresh",
              )
            }}
          </Button>
          <Button
            variant="outline"
            size="sm"
            :disabled="!visibleEntries.length || clearing"
            @click="downloadLogs"
          >
            <Icon name="lucide:download" />
            {{ t("site.laravelLogs.download") }}
          </Button>
          <Button
            v-if="canDelete && file"
            variant="outline"
            size="sm"
            class="text-destructive hover:text-destructive"
            :disabled="clearing || loading"
            @click="clearLog"
          >
            <Icon name="lucide:trash-2" />
            {{ t("site.laravelLogs.clear") }}
          </Button>
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <Input
          v-model="search"
          type="search"
          :aria-label="t('site.laravelLogs.search')"
          :placeholder="t('site.laravelLogs.search')"
          class="h-9 min-w-40 flex-1"
        />
        <div class="relative">
          <select
            v-model="levelFilter"
            :aria-label="t('site.laravelLogs.level')"
            :class="selectClass"
          >
            <option value="">{{ t("site.laravelLogs.allLevels") }}</option>
            <option v-for="level in levels" :key="level" :value="level">
              {{ level }}
            </option>
          </select>
          <ChevronDown :class="selectChevronClass" aria-hidden="true" />
        </div>
      </div>
    </template>

    <div
      ref="viewport"
      class="min-h-0 flex-1 overflow-y-auto"
      :class="
        waitingForEntries
          ? 'grid place-items-center'
          : 'rounded-lg border bg-muted/25'
      "
      :aria-busy="loading && !waitingForEntries"
    >
      <p v-if="error" role="alert" class="p-4 text-sm text-destructive">
        {{ t(`site.laravelLogs.${error}`) }}
      </p>
      <div
        v-if="waitingForEntries"
        role="status"
        class="flex items-center gap-3 rounded-lg border bg-muted/25 px-4 py-3"
      >
        <div
          class="grid size-9 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground"
        >
          <FileText class="size-4" aria-hidden="true" />
        </div>
        <p class="text-sm font-medium">{{ t("site.laravelLogs.loading") }}</p>
      </div>
      <p
        v-else-if="!visibleEntries.length && !error"
        role="status"
        class="p-8 text-center text-sm text-muted-foreground"
      >
        {{
          t(
            entries.length
              ? "site.laravelLogs.noMatches"
              : "site.laravelLogs.empty",
          )
        }}
      </p>
      <div v-else-if="visibleEntries.length" class="divide-y">
        <details
          v-for="entry in visibleEntries"
          :key="`${file}:${entry.offset}`"
          class="group bg-background"
        >
          <summary
            class="flex cursor-pointer list-none gap-2 px-3 py-3 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4 [&::-webkit-details-marker]:hidden"
          >
            <Icon
              name="lucide:chevron-right"
              class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-90"
            />
            <div class="min-w-0 space-y-1">
              <div
                v-if="entry.timestamp || entry.level || entry.channel"
                class="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs"
              >
                <time
                  v-if="entry.timestamp"
                  :datetime="entry.timestamp"
                  class="tabular-nums text-muted-foreground"
                  >{{ entry.timestamp }}</time
                >
                <span
                  v-if="entry.level"
                  class="rounded px-1.5 py-0.5 font-semibold"
                  :class="levelColor(entry.level)"
                  >{{ entry.level }}</span
                >
                <span
                  v-if="entry.channel"
                  class="break-all text-muted-foreground"
                  >{{ entry.channel }}</span
                >
              </div>
              <p class="line-clamp-2 break-words font-mono text-sm">
                {{ entry.message || t("site.laravelLogs.entryDetails") }}
              </p>
            </div>
          </summary>
          <div class="space-y-2 border-t bg-muted/40 px-4 py-3 sm:px-8">
            <pre
              class="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed"
              >{{ entry.raw }}</pre
            >
            <p v-if="entry.truncated" class="text-sm text-muted-foreground">
              {{ t("site.laravelLogs.truncated") }}
            </p>
          </div>
        </details>
      </div>
      <div v-if="nextCursor && !error" class="flex justify-center border-t p-3">
        <Button
          variant="outline"
          size="sm"
          :disabled="loading || clearing"
          @click="loadLogs('older')"
        >
          {{
            t(
              loadingMode === "older"
                ? "common.loading"
                : "site.laravelLogs.loadOlder",
            )
          }}
        </Button>
      </div>
    </div>

    <SharedConfirmationDialog ref="confirmation" />
  </div>
</template>
