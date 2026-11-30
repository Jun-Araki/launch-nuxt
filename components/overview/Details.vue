<script setup lang="ts">
import { toast } from "vue-sonner";
defineProps<{
  rows: { label: string; value: string; copy?: string; mono?: boolean }[];
}>();
const { t } = useI18n();
const copyValue = async (label: string, value: string) => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(t("workload.copy.success", { label }));
  } catch {
    toast.error(t("workload.copy.failed", { label }));
  }
};
</script>
<template>
  <section class="space-y-3">
    <h2 class="text-lg font-semibold">
      {{ t("workload.application.general.operational.runtimeTitle") }}
    </h2>
    <dl class="divide-y rounded-lg border bg-card">
      <div
        v-for="row in rows"
        :key="row.label"
        class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm"
      >
        <dt class="font-medium">{{ row.label }}</dt>
        <dd class="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          <span class="break-all" :class="row.mono && 'font-mono text-xs'">{{
            row.value
          }}</span>
          <button
            v-if="row.copy"
            type="button"
            class="rounded p-1 hover:bg-muted"
            :aria-label="t('workload.actions.copy') + ' ' + row.label"
            @click="copyValue(row.label, row.copy)"
          >
            <Icon name="lucide:copy" class="size-3.5" />
          </button>
        </dd>
      </div>
    </dl>
  </section>
</template>
