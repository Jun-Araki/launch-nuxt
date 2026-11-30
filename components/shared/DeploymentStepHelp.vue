<script setup lang="ts">
import { Info } from "lucide-vue-next";
import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
const { t } = useI18n();
const helpOpen = ref(false);
</script>
<template>
  <TooltipProvider :delay-duration="150">
    <Tooltip v-model:open="helpOpen" disable-closing-trigger>
      <TooltipTrigger as-child>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="size-9 text-muted-foreground"
          :aria-label="t('site.deploymentLogs.helpTitle')"
          @click="helpOpen = true"
          ><Info class="size-4"
        /></Button>
      </TooltipTrigger>
      <TooltipContent
        align="start"
        :collision-padding="12"
        class="max-w-[min(20rem,calc(100vw-1.5rem))] space-y-2 p-3"
      >
        <p class="font-semibold">
          {{ t("site.deploymentLogs.helpTitle") }}
        </p>
        <p>{{ t("site.deploymentLogs.helpText") }}</p>
        <code class="block rounded bg-muted px-2 py-1.5 text-xs"
          >echo '** Install dependencies **'</code
        >
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
</template>
