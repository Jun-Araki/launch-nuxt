<script setup lang="ts">
import { computed, ref } from "vue";
import type { MetricsData } from "~/composables/useMetricsStream";

const props = defineProps<{ history: MetricsData[]; cores?: number }>();
const { t, locale } = useI18n();
const resources = [
  { key: "cpu", icon: "lucide:cpu", read: (m: MetricsData) => m.cpu },
  {
    key: "memory",
    icon: "lucide:memory-stick",
    read: (m: MetricsData) => m.memory.percent,
  },
  {
    key: "disk",
    icon: "lucide:hard-drive",
    read: (m: MetricsData) => m.disk.percent,
  },
  { key: "load", icon: "lucide:activity", read: (m: MetricsData) => m.load[0] },
] as const;
const selected = ref<(typeof resources)[number]>(resources[0]);
const latest = computed(() => props.history.at(-1));
const valueLabel = (resource: typeof selected.value) => {
  if (!latest.value) return "—";
  const value = resource.read(latest.value);
  return resource.key === "load" ? value.toFixed(2) : value.toFixed(1) + "%";
};
const end = computed(() => Date.parse(latest.value?.timestamp || ""));
const windowMs = 60_000;
const samples = computed(() =>
  props.history
    .map((sample) => ({
      time: Date.parse(sample.timestamp),
      value: selected.value.read(sample),
    }))
    .filter(
      (p) =>
        Number.isFinite(p.value) &&
        p.time >= end.value - windowMs &&
        p.time <= end.value,
    ),
);
const ceiling = computed(() =>
  selected.value.key === "load"
    ? Math.max(1, Math.ceil(Math.max(0, ...samples.value.map((p) => p.value))))
    : 100,
);
const points = computed(() =>
  samples.value.map((p) => ({
    time: p.time,
    x: 1000 * (1 - (end.value - p.time) / windowMs),
    y: 100 * (1 - Math.min(1, Math.max(0, p.value / ceiling.value))),
  })),
);
const path = computed(() =>
  points.value
    .map(
      (p, i) =>
        (!i || p.time - points.value[i - 1]!.time > 3000 ? "M" : "L") +
        p.x.toFixed(2) +
        " " +
        p.y.toFixed(2),
    )
    .join(" "),
);
const clock = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }),
);
const capacity = (bytes: number) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.max(0, Math.min(4, Math.floor(Math.log2(bytes || 1) / 10)));
  return (bytes / 1024 ** i).toFixed(i ? 1 : 0) + " " + units[i];
};
const detail = computed(() => {
  const m = latest.value;
  if (!m) return "";
  if (selected.value.key === "load")
    return [
      t("server.metrics.oneMinute") + " " + m.load[0].toFixed(2),
      t("server.metrics.fiveMinutes") + " " + m.load[1].toFixed(2),
      t("server.metrics.fifteenMinutes") + " " + m.load[2].toFixed(2),
    ].join("  ·  ");
  if (selected.value.key === "cpu")
    return props.cores
      ? t("server.metrics.coreTotal", { count: props.cores })
      : "";
  const storage = m[selected.value.key];
  return (
    t("server.metrics.capacityUsed", {
      used: capacity(storage.used),
      total: capacity(storage.total),
    }) +
    " · " +
    t("server.metrics.free", { value: capacity(storage.free) })
  );
});
</script>

<template>
  <section
    class="grid overflow-hidden rounded-lg border bg-card md:grid-cols-[13rem_minmax(0,1fr)]"
  >
    <div class="border-b bg-muted/20 p-3 md:border-b-0 md:border-r">
      <h2 class="mb-2 px-2 pt-1 text-sm font-semibold">
        {{ t("server.metrics.liveResources") }}
      </h2>
      <div
        class="grid grid-cols-2 gap-1 md:grid-cols-1"
        role="group"
        :aria-label="t('server.metrics.liveResources')"
      >
        <button
          v-for="resource in resources"
          :key="resource.key"
          type="button"
          :aria-pressed="selected.key === resource.key"
          class="flex items-center gap-2 rounded-md border px-2.5 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :class="
            selected.key === resource.key
              ? 'border-border bg-background font-medium'
              : 'border-transparent text-muted-foreground hover:bg-muted'
          "
          @click="selected = resource"
        >
          <Icon :name="resource.icon" class="size-4 shrink-0" />
          {{ t("server.metrics." + resource.key) }}
          <span class="ml-auto text-xs tabular-nums">{{
            valueLabel(resource)
          }}</span>
        </button>
      </div>
    </div>
    <div class="min-w-0 p-4 sm:p-5">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h3 class="text-sm font-medium">
            {{ t("server.metrics." + selected.key) }}
          </h3>
          <p class="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
            {{ valueLabel(selected) }}
          </p>
          <p class="min-h-5 text-xs text-muted-foreground">{{ detail }}</p>
        </div>
        <span class="text-xs text-muted-foreground">{{
          t("server.metrics.lastMinute")
        }}</span>
      </div>
      <div
        class="mt-4 grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 text-[11px] tabular-nums text-muted-foreground"
      >
        <div class="flex h-32 flex-col justify-between text-right">
          <span v-for="tick in [ceiling, ceiling / 2, 0]" :key="tick"
            >{{ tick }}{{ selected.key === "load" ? "" : "%" }}</span
          >
        </div>
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          class="h-32 w-full overflow-visible"
          role="img"
          :aria-label="
            t('server.metrics.' + selected.key) + ' · ' + valueLabel(selected)
          "
        >
          <line
            v-for="y in [0, 50, 100]"
            :key="y"
            x1="0"
            x2="1000"
            :y1="y"
            :y2="y"
            vector-effect="non-scaling-stroke"
            class="stroke-border"
          />
          <path
            :d="path"
            fill="none"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
            stroke-linejoin="round"
            stroke-linecap="round"
            class="stroke-emerald-600 dark:stroke-emerald-400"
          />
          <circle
            v-if="points.length === 1"
            :cx="points[0]!.x"
            :cy="points[0]!.y"
            r="1"
            class="fill-emerald-600"
          />
        </svg>
        <div
          v-if="Number.isFinite(end)"
          class="col-start-2 mt-2 flex justify-between"
        >
          <span v-for="offset in [windowMs, windowMs / 2, 0]" :key="offset">{{
            clock.format(end - offset)
          }}</span>
        </div>
      </div>
    </div>
  </section>
</template>
