<script setup lang="ts">
import { useVirtualList } from "@vueuse/core";
import type { DeploymentLogLine } from "~/utils/deploymentLog";

const props = defineProps<{
  lines: DeploymentLogLine[];
  label: string;
  live?: boolean;
}>();
const rowHeight = 24;
const { list, containerProps, wrapperProps } = useVirtualList(
  toRef(props, "lines"),
  { itemHeight: rowHeight, overscan: 8 },
);
const panel = containerProps.ref;
const following = ref(true);
function onScroll() {
  containerProps.onScroll();
  const el = panel.value;
  if (el)
    following.value =
      el.scrollHeight - el.scrollTop - el.clientHeight < rowHeight;
}
function followOutput() {
  if (props.live && following.value && panel.value)
    panel.value.scrollTop = panel.value.scrollHeight;
}
onMounted(followOutput);
watch(() => props.lines.length, followOutput, { flush: "post" });
</script>
<template>
  <div
    ref="panel"
    tabindex="0"
    role="region"
    :aria-label="label"
    class="max-h-96 overflow-auto focus-visible:outline-ring"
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
