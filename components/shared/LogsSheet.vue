<script setup lang="ts">
import { toast } from "vue-sonner";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import type { LogInfo } from "~/types";
import { useStableMetadataLabels } from "~/composables/useStableMetadataLabels";

const { t } = useI18n();
const { getLogName } = useStableMetadataLabels();

interface Props {
  serverId: string;
  type?: "server" | "site";
  siteId?: string;
}

const props = withDefaults(defineProps<Props>(), {
  type: "server",
  siteId: "",
});

const logs = ref<LogInfo[]>([]);
const isLoading = ref(false);
const isSheetOpen = ref(false);
const selectedLog = ref<LogInfo | null>(null);
const isDropdownOpen = ref(false);
let listRequest = 0;

const fetchLogs = async () => {
  if (isLoading.value || logs.value.length > 0) return;

  const requestId = ++listRequest;
  isLoading.value = true;
  try {
    const endpoint =
      props.type === "site"
        ? `/servers/${props.serverId}/sites/${props.siteId}/logs`
        : `/servers/${props.serverId}/logs`;
    const data = await $api<{ data: LogInfo[] }>(endpoint);
    if (requestId === listRequest) logs.value = data.data;
  } catch {
    if (requestId === listRequest) toast.error(t("common.loadLogsFailed"));
  } finally {
    if (requestId === listRequest) isLoading.value = false;
  }
};

const openLog = (log: LogInfo) => {
  selectedLog.value = log;
  isSheetOpen.value = true;
  isDropdownOpen.value = false;
};

const entityId = computed(() => {
  return props.type === "site" ? props.siteId || "" : props.serverId;
});

const selectedLogName = computed(() =>
  selectedLog.value ? getLogName(selectedLog.value) : t("common.logs"),
);
const isLaravelLog = computed(
  () => props.type === "site" && selectedLog.value?.file_type === "laravel_log",
);

watch([() => props.serverId, () => props.siteId, () => props.type], () => {
  listRequest++;
  isLoading.value = false;
  isDropdownOpen.value = false;
  logs.value = [];
  isSheetOpen.value = false;
  selectedLog.value = null;
});
</script>

<template>
  <div>
    <DropdownMenu
      v-model:open="isDropdownOpen"
      @update:open="(open) => open && fetchLogs()"
    >
      <DropdownMenuTrigger as-child>
        <Button variant="outline" size="sm">
          <Icon name="lucide:scroll-text" class="mr-2 h-4 w-4" />
          {{ t("common.logs") }}
          <Icon name="lucide:chevron-down" class="ml-1 h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-56">
        <DropdownMenuLabel>{{ t("common.viewLogs") }}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div v-if="isLoading" class="flex items-center justify-center py-4">
          <Icon
            name="lucide:loader-2"
            class="h-4 w-4 animate-spin text-muted-foreground"
          />
        </div>
        <template v-else-if="logs.length > 0">
          <DropdownMenuItem
            v-for="log in logs"
            :key="log.file_type || log.software || log.show_route"
            class="cursor-pointer"
            @click="openLog(log)"
          >
            <Icon name="lucide:file-text" class="mr-2 h-4 w-4" />
            {{ getLogName(log) }}
          </DropdownMenuItem>
        </template>
        <div v-else class="px-2 py-4 text-center text-sm text-muted-foreground">
          {{ t("common.noLogs") }}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>

    <Sheet v-model:open="isSheetOpen">
      <SheetContent
        class="!inset-y-auto !top-16 !bottom-4 !right-3 !h-auto w-[calc(100%_-_1.5rem)] rounded-lg border sm:max-w-5xl flex flex-col"
      >
        <SheetHeader>
          <SheetTitle>{{ selectedLogName }}</SheetTitle>
          <SheetDescription>
            {{
              isLaravelLog
                ? t("site.laravelLogs.description")
                : t(
                    type === "site"
                      ? "common.siteLogsFor"
                      : "common.serverLogsFor",
                    { name: selectedLogName },
                  )
            }}
          </SheetDescription>
        </SheetHeader>
        <div class="mt-4 flex-1 min-h-0 flex flex-col">
          <SiteLaravelLogViewer
            v-if="isSheetOpen && isLaravelLog && siteId"
            :key="`${serverId}-${siteId}`"
            :server-id="serverId"
            :site-id="siteId"
          />
          <ServerLogViewer
            v-else-if="isSheetOpen && selectedLog"
            :key="`${selectedLog.software}-${entityId}`"
            :server-id="serverId"
            :entity="type"
            :entity-id="entityId"
            :software="selectedLog.software"
            :route="selectedLog.show_route"
            no-timestamp
          />
        </div>
      </SheetContent>
    </Sheet>
  </div>
</template>
