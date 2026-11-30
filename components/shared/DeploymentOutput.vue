<script setup lang="ts">
import {
  CircleCheck,
  CircleX,
  CircleDot,
  CircleMinus,
  Maximize2,
  ArrowLeft,
} from "lucide-vue-next";
import { useClipboard, useVirtualList } from "@vueuse/core";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { readDeploymentLog } from "~/utils/deploymentLog";

const props = defineProps<{
  raw: string;
  status: string;
  finishedAt?: string | null;
  error: string;
  waiting: boolean;
}>();
defineEmits<{ retry: [] }>();
const { t, te } = useI18n();
const log = computed(() =>
  readDeploymentLog(props.raw, props.status, props.finishedAt),
);
const pinned = ref<string>();
const full = ref(false);
const search = ref("");
const active = computed(
  () =>
    log.value.steps.find((s) => s.id === pinned.value) ??
    log.value.steps.find(
      (s) => s.state === "failed" || s.state === "running",
    ) ??
    log.value.steps.filter((s) => s.state !== "pending").at(-1) ??
    log.value.steps[0],
);
const title = (name: string) =>
  te("site.deploymentLogs.steps." + name)
    ? t("site.deploymentLogs.steps." + name)
    : name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const source = computed(() =>
  full.value ? log.value.lines : (active.value?.lines ?? []),
);
const visible = computed(() => {
  const needle = search.value.trim().toLowerCase();
  return source.value
    .map((text, i) => ({ text, n: i + 1 }))
    .filter((line) => !needle || line.text.toLowerCase().includes(needle));
});
const { copy, copied } = useClipboard({ legacy: true });
const icons = {
  completed: CircleCheck,
  failed: CircleX,
  running: CircleDot,
  pending: CircleMinus,
  cancelled: CircleMinus,
};
const duration = (s: { started?: number; ended?: number }) =>
  s.started !== undefined && s.ended !== undefined && s.ended >= s.started
    ? t("site.deploymentLogs.seconds", { n: s.ended - s.started })
    : "";
const choose = (id: string) => {
  pinned.value = id;
  full.value = false;
  search.value = "";
};
const changeFull = () => {
  full.value = !full.value;
  search.value = "";
};
// Keep full transcripts searchable while mounting only the visible lines.
const {
  list: rendered,
  containerProps,
  wrapperProps,
  scrollTo,
} = useVirtualList(visible, { itemHeight: 24, overscan: 12 });
const panel = containerProps.ref;
const follow = ref(true);
const onScroll = () => {
  containerProps.onScroll();
  const el = panel.value;
  if (el) follow.value = el.scrollHeight - el.clientHeight - el.scrollTop < 30;
};
watch(
  [() => active.value?.id, full, search],
  () => {
    if (panel.value) scrollTo(0);
    follow.value = true;
  },
  { flush: "post" },
);
watch(
  () => props.raw,
  () => {
    if (
      panel.value &&
      follow.value &&
      !search.value &&
      active.value?.state === "running"
    )
      panel.value.scrollTop = panel.value.scrollHeight;
  },
  { flush: "post" },
);
</script>
<template>
  <div
    class="grid min-h-[55vh] md:min-h-[calc(100dvh-20rem)] md:grid-cols-[minmax(13rem,24%)_minmax(0,1fr)]"
  >
    <nav
      :aria-label="t('site.deploymentLogs.stepList')"
      class="max-h-48 overflow-auto border-b py-3 md:max-h-none md:border-b-0 md:border-r md:pr-3"
    >
      <button
        v-for="s in log.steps"
        :key="s.id"
        type="button"
        :aria-current="!full && active?.id === s.id ? 'step' : undefined"
        class="flex w-full items-center gap-3 border-b border-l-2 border-l-transparent px-3 py-3 text-left text-sm hover:bg-muted/50 focus-visible:outline-ring"
        :class="
          !full && active?.id === s.id
            ? s.state === 'failed'
              ? '!border-l-red-500 bg-red-500/10'
              : '!border-l-foreground bg-muted'
            : ''
        "
        @click="choose(s.id)"
      >
        <component
          :is="icons[s.state]"
          class="size-5 shrink-0"
          :class="{
            'text-emerald-600 dark:text-emerald-400': s.state === 'completed',
            'text-red-600 dark:text-red-400': s.state === 'failed',
            'text-muted-foreground': s.state === 'pending',
          }"
        />
        <span class="sr-only">{{
          t("site.deploymentLogs.states." + s.state)
        }}</span>
        <span class="flex-1 font-medium">{{ title(s.name) }}</span>
        <span class="text-xs tabular-nums text-muted-foreground">{{
          duration(s) || "—"
        }}</span>
      </button>
    </nav>
    <section class="flex min-w-0 flex-col pt-4 md:pl-6">
      <div class="flex flex-wrap items-center gap-2 border-b pb-3">
        <h2
          class="mr-auto flex w-full items-baseline gap-3 text-2xl sm:w-auto font-semibold tracking-tight"
        >
          {{
            full
              ? t("site.deploymentLogs.full")
              : title(active?.name || "output")
          }}
          <small
            v-if="active && !full"
            class="text-xs font-normal text-muted-foreground"
            >{{ duration(active) }}</small
          >
        </h2>
        <label class="relative min-w-0 flex-1 sm:flex-none"
          ><Icon
            name="lucide:search"
            class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            v-model="search"
            type="search"
            :aria-label="t('site.deploymentLogs.find')"
            :placeholder="t('site.deploymentLogs.find')"
            class="h-9 w-full pl-8 sm:w-60"
        /></label>
        <Button
          size="sm"
          variant="outline"
          class="h-9"
          :disabled="!source.length"
          @click="copy(source.join('\n'))"
          ><Icon :name="copied ? 'lucide:check' : 'lucide:copy'" />{{
            t(copied ? "site.common.copied" : "site.common.copy")
          }}</Button
        >
      </div>
      <div
        v-if="error"
        role="alert"
        class="flex items-center gap-2 py-3 text-sm text-destructive"
      >
        {{ error
        }}<Button size="sm" variant="outline" @click="$emit('retry')">{{
          t("server.provisionStatus.tryAgain")
        }}</Button>
      </div>
      <div
        ref="panel"
        class="min-h-48 max-h-[60vh] flex-1 overflow-auto py-3"
        tabindex="0"
        :aria-label="t('site.deploymentLogs.steps.output')"
        @scroll="onScroll"
      >
        <p
          v-if="!visible.length && !error"
          role="status"
          class="p-3 text-sm text-muted-foreground"
        >
          {{
            t(
              waiting
                ? "server.logViewer.connecting"
                : search
                  ? "site.deploymentLogs.noMatches"
                  : active?.state === "pending"
                    ? "site.deploymentLogs.notStarted"
                    : "server.logViewer.empty",
            )
          }}
        </p>
        <div v-bind="wrapperProps">
          <div
            v-for="{ data: line } in rendered"
            :key="line.n"
            class="grid min-w-full w-max grid-cols-[3.25rem_1fr] font-mono text-sm leading-6"
            :class="
              active?.state === 'failed' &&
              /\b(?:error|failed|fatal|could not resolve)\b/i.test(line.text)
                ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                : ''
            "
          >
            <span
              aria-hidden="true"
              class="select-none border-r pr-3 text-right tabular-nums text-muted-foreground"
              >{{ line.n }}</span
            ><span class="whitespace-pre px-4">{{ line.text }}</span>
          </div>
        </div>
      </div>
      <footer
        v-if="log.steps.some((s) => s.name !== 'output')"
        class="border-t py-3"
      >
        <Button size="sm" variant="outline" @click="changeFull"
          >{{
            t(
              full
                ? "site.deploymentLogs.backToStep"
                : "site.deploymentLogs.viewFull",
            )
          }}<component :is="full ? ArrowLeft : Maximize2" class="size-4"
        /></Button>
      </footer>
    </section>
  </div>
</template>
