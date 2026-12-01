<script setup lang="ts">
import { useVirtualList } from "@vueuse/core";
import { nextTick } from "vue";
import type { DeploymentLogLine } from "~/utils/deploymentLog";

const props = defineProps<{
  lines: DeploymentLogLine[];
  label: string;
  live?: boolean;
}>();
const emit = defineEmits<{ "follow-change": [following: boolean] }>();
const rowHeight = 24;
const { list, containerProps, wrapperProps } = useVirtualList(
  toRef(props, "lines"),
  { itemHeight: rowHeight, overscan: 8 },
);
const panel = containerProps.ref;
let following = true;
let lastScrollTop = 0;

function readPosition(el: HTMLElement) {
  lastScrollTop = el.scrollTop;
  // scrollTop can be fractional while the two heights are rounded to pixels.
  const atBottom = el.scrollHeight - el.clientHeight - el.scrollTop <= 1;
  if (following !== atBottom) {
    following = atBottom;
    emit("follow-change", following);
  }
}
function onScroll() {
  containerProps.onScroll();
  const el = panel.value;
  // A paused reader can catch up after the next step has already started.
  if (el && (props.live || !following)) readPosition(el);
}
function followOutput() {
  const el = panel.value;
  if (!props.live || !following || !el) return;
  el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
  lastScrollTop = el.scrollTop;
  containerProps.onScroll();
}
onMounted(followOutput);
watch([() => props.lines, () => props.live], ([, live], [, wasLive]) => {
  const el = panel.value;
  if (!live || !el) return;
  // A scroll may already have moved the viewport before its event is delivered.
  // Read against the old content height, then follow after the new rows render.
  if (wasLive && el.scrollTop !== lastScrollTop) readPosition(el);
  if (following) void nextTick(followOutput);
});
</script>
<template>
  <div
    ref="panel"
    tabindex="0"
    role="region"
    :aria-label="label"
    class="max-h-96 overflow-auto scroll-auto [overflow-anchor:none] focus-visible:outline-ring"
    :style="{ height: lines.length * rowHeight + 'px' }"
    @scroll="onScroll"
  >
    <div v-bind="wrapperProps">
      <div
        v-for="{ data: line } in list"
        :key="line.number"
        class="grid h-6 w-max min-w-full grid-cols-[3.25rem_1fr] items-baseline font-mono text-[13px] leading-6"
      >
        <span
          aria-hidden="true"
          class="select-none pr-3 text-right tabular-nums text-muted-foreground"
          >{{ line.number }}</span
        >
        <strong
          v-if="line.heading"
          class="whitespace-pre px-2 font-sans text-sm font-bold"
          >{{ line.text }}</strong
        >
        <span v-else class="whitespace-pre px-2">{{ line.text }}</span>
      </div>
    </div>
  </div>
</template>
