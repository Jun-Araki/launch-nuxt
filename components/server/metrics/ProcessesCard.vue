<script setup lang="ts">
import type { MetricsProcess } from "~/composables/useMetricsStream";

interface Props {
  processes: MetricsProcess[];
}

defineProps<Props>();
const { t } = useI18n();

const usageClass = (percent: number) =>
  percent >= 50
    ? "text-red-700 dark:text-red-400"
    : percent >= 25
      ? "text-amber-700 dark:text-amber-400"
      : "";
</script>

<template>
  <section class="min-w-0 overflow-hidden rounded-lg border bg-card">
    <h2 class="px-4 py-3 font-semibold">
      {{ t("server.metrics.topProcesses") }}
    </h2>
    <div v-if="processes.length" class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="border-y bg-muted/30 text-xs text-muted-foreground">
          <tr>
            <th scope="col" class="px-4 py-2 font-medium">
              {{ t("server.metrics.command") }}
            </th>
            <th scope="col" class="px-2 font-medium">PID</th>
            <th scope="col" class="px-2 font-medium">
              {{ t("server.metrics.user") }}
            </th>
            <th scope="col" class="px-2 text-right font-medium">
              {{ t("server.metrics.cpu") }}
            </th>
            <th scope="col" class="pl-2 pr-4 text-right font-medium">
              {{ t("server.metrics.memoryShort") }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y">
          <tr
            v-for="process in processes.slice(0, 5)"
            :key="process.pid"
            class="tabular-nums"
          >
            <td
              class="max-w-32 truncate px-4 py-2 font-mono text-xs"
              :title="process.command"
            >
              {{ process.command }}
            </td>
            <td class="px-2 text-xs text-muted-foreground">
              {{ process.pid }}
            </td>
            <td
              class="max-w-20 truncate px-2 text-xs text-muted-foreground"
              :title="process.user"
            >
              {{ process.user }}
            </td>
            <td class="px-2 text-right" :class="usageClass(process.cpu)">
              {{ process.cpu.toFixed(1) }}%
            </td>
            <td class="pl-2 pr-4 text-right" :class="usageClass(process.mem)">
              {{ process.mem.toFixed(1) }}%
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="px-4 pb-4 text-sm text-muted-foreground">
      {{ t("server.metrics.noProcessData") }}
    </p>
  </section>
</template>
