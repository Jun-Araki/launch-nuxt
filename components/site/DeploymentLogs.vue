<script setup lang="ts">
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";

interface Props {
  serverId: string;
  taskId: string;
  commitMessage?: string;
  commitSha?: string;
  live?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  commitMessage: "",
  commitSha: "",
  live: false,
});
const { t } = useI18n();

const isOpen = ref(false);

const description = computed(() => {
  const parts: string[] = [];
  if (props.commitSha) {
    parts.push(props.commitSha.substring(0, 6));
  }
  if (props.commitMessage) {
    const heading = props.commitMessage.split("\n")[0];
    parts.push(heading);
  }
  return parts.join(" - ");
});
</script>

<template>
  <Sheet v-model:open="isOpen">
    <SheetTrigger as-child>
      <Button variant="outline" size="sm">
        <Icon :name="live ? 'lucide:terminal' : 'lucide:scroll-text'" />
        {{ t(live ? "site.deploymentLogs.live" : "site.deploymentLogs.view") }}
      </Button>
    </SheetTrigger>
    <SheetContent
      class="!inset-y-auto !top-16 !bottom-4 !right-3 !h-auto w-[calc(100%_-_1.5rem)] rounded-lg border sm:max-w-4xl flex flex-col overflow-hidden outline-none"
    >
      <SheetHeader class="shrink-0">
        <SheetTitle>{{ t("site.deploymentLogs.title") }}</SheetTitle>
        <SheetDescription v-if="description || live">
          {{ description || t("site.deploymentLogs.liveDescription") }}
        </SheetDescription>
      </SheetHeader>
      <div class="mt-4 flex flex-col flex-1 min-h-0">
        <ServerLogViewer
          v-if="isOpen"
          :server-id="serverId"
          entity="task"
          :entity-id="taskId"
          :no-timestamp="true"
          hide-options
          container-class-name="h-full rounded-b-lg"
        />
      </div>
    </SheetContent>
  </Sheet>
</template>
