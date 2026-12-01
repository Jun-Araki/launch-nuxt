<script setup lang="ts">
import { toast } from "vue-sonner";
import { isScriptServerReady } from "~/composables/useScripts";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import { Badge } from "~/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

interface Script {
  id: string;
  name: string;
  run_as: "root" | "local";
  content: string;
}

interface Server {
  id: string;
  name: string;
  public_ipv4: string;
  provider: string;
  connected: boolean;
  status: string;
  provisioned_at: string;
}

interface Props {
  script: Script;
  server?: Server;
}

const props = defineProps<Props>();
const { t, locale } = useI18n();
const { canEdit } = useCan();

const emit = defineEmits<{
  ran: [];
}>();

const open = defineModel<boolean>("open", { default: false });
const isLoading = ref(false);
const isLoadingServers = ref(true);
const search = ref("");
const visibleServers = computed(() =>
  servers.value.filter((server) =>
    `${server.name} ${server.public_ipv4}`
      .toLowerCase()
      .includes(search.value.trim().toLowerCase()),
  ),
);
const servers = ref<Server[]>([]);
const selectedServers = ref<string[]>([]);
const runAs = ref<"root" | "local">("root");

// Execution monitor state
const showMonitor = ref(false);
const executionBatchId = ref("");
const executionServerIds = ref<string[]>([]);

const providerLabels: Record<string, string> = {
  digitalocean: "DigitalOcean",
  hetzner: "Hetzner",
  linode: "Linode",
  vultr: "Vultr",
  aws: "AWS",
};

const localeTag = computed(() => (locale.value === "ja" ? "ja-JP" : "en-US"));
const numberFormatter = computed(() => new Intl.NumberFormat(localeTag.value));

const getProviderLabel = (provider: string) => {
  if (provider === "custom_server")
    return t("operations.scripts.run.customProvider");
  return providerLabels[provider] || provider;
};

const fetchServers = async () => {
  isLoadingServers.value = true;
  servers.value = [];
  if (props.server) {
    servers.value = isScriptServerReady(props.server) ? [props.server] : [];
    selectedServers.value = servers.value.map((server) => server.id);
    isLoadingServers.value = false;
    return;
  }
  try {
    const response = await $api<{ data: Server[] }>("/servers");
    servers.value = response.data.filter(isScriptServerReady);
  } catch {
    toast.error(t("operations.scripts.run.loadServersError"));
  } finally {
    isLoadingServers.value = false;
  }
};

const canSubmit = computed(() => {
  if (isLoading.value || isLoadingServers.value || !canEdit.value) return false;
  if (selectedServers.value.length === 0) return false;
  return true;
});

const toggleServer = (serverId: string) => {
  const index = selectedServers.value.indexOf(serverId);
  if (index === -1) {
    selectedServers.value.push(serverId);
  } else {
    selectedServers.value.splice(index, 1);
  }
};

const selectAll = () => {
  if (
    visibleServers.value.length > 0 &&
    visibleServers.value.every((server) =>
      selectedServers.value.includes(server.id),
    )
  ) {
    selectedServers.value = selectedServers.value.filter(
      (id) => !visibleServers.value.some((server) => server.id === id),
    );
  } else {
    selectedServers.value = [
      ...new Set([
        ...selectedServers.value,
        ...visibleServers.value.map((s) => s.id),
      ]),
    ];
  }
};

const isSelected = (serverId: string) => {
  return selectedServers.value.includes(serverId);
};

const allSelected = computed(() => {
  return (
    servers.value.length > 0 &&
    visibleServers.value.length > 0 &&
    visibleServers.value.every((server) =>
      selectedServers.value.includes(server.id),
    )
  );
});

const formatSelectedCount = (count: number) =>
  t(
    count === 1
      ? "operations.scripts.run.selectedOne"
      : "operations.scripts.run.selectedMany",
    { count: numberFormatter.value.format(count) },
  );

const formatRunButton = (count: number) =>
  t(
    count === 1
      ? "operations.scripts.run.runOnOne"
      : "operations.scripts.run.runOnMany",
    { count: numberFormatter.value.format(count) },
  );

const onSubmit = async () => {
  if (!canEdit.value || isLoading.value || isLoadingServers.value) return;
  if (selectedServers.value.length === 0) {
    toast.error(t("operations.scripts.run.selectServerError"));
    return;
  }

  isLoading.value = true;
  try {
    const response = await $api<{ data: { batch_id: string } }>(
      `/scripts/${props.script.id}/execute`,
      {
        method: "POST",
        body: {
          server_ids: selectedServers.value,
          run_as: runAs.value,
        },
      },
    );

    // Store execution info and open monitor
    executionBatchId.value = response.data.batch_id;
    executionServerIds.value = [...selectedServers.value];

    const selectedCount = selectedServers.value.length;
    toast.success(
      t(
        selectedCount === 1
          ? "operations.scripts.run.startedOne"
          : "operations.scripts.run.startedMany",
        {
          name: props.script.name,
          count: numberFormatter.value.format(selectedCount),
        },
      ),
    );
    open.value = false;
    selectedServers.value = [];

    // Open execution monitor
    showMonitor.value = true;

    emit("ran");
  } catch (error: unknown) {
    const err = error as { data?: { message?: string } };
    toast.error(err.data?.message || t("operations.scripts.run.runError"));
  } finally {
    isLoading.value = false;
  }
};

watch(
  open,
  (isOpen) => {
    if (isOpen) {
      selectedServers.value = [];
      search.value = "";
      runAs.value = props.script.run_as || "root";
      fetchServers();
    }
  },
  { immediate: true },
);
</script>

<template>
  <!-- Execution Monitor -->
  <ScriptsExecutionMonitor
    v-model:open="showMonitor"
    :script-id="script.id"
    :script-name="script.name"
    :batch-id="executionBatchId"
    :server-ids="executionServerIds"
  />

  <Dialog v-model:open="open">
    <DialogContent class="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ t("operations.scripts.run.title") }}</DialogTitle>
        <DialogDescription>
          {{ t("operations.scripts.run.description", { name: script.name }) }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-4">
        <!-- Script preview -->
        <div class="rounded-lg border bg-muted/50 p-3">
          <p class="mb-2 text-sm font-medium">{{ script.name }}</p>
          <SharedCodeEditor
            :model-value="script.content"
            readonly
            language="shell"
            :aria-label="t('operations.scripts.create.script')"
            :fold-gutter="false"
            class="h-40"
          />
        </div>

        <!-- Run as selection -->
        <div class="space-y-2">
          <Label>{{ t("operations.scripts.common.runAs") }}</Label>
          <Select v-model="runAs">
            <SelectTrigger>
              <SelectValue
                :placeholder="t('operations.scripts.run.userPlaceholder')"
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="root">{{
                t("operations.scripts.common.root")
              }}</SelectItem>
              <SelectItem value="local">{{
                t("operations.scripts.common.captain")
              }}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <!-- Server selection -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <Label>{{ t("operations.scripts.run.selectServers") }}</Label>
            <Button
              v-if="!server && visibleServers.length > 0"
              type="button"
              variant="ghost"
              size="sm"
              @click="selectAll"
            >
              {{
                allSelected
                  ? t("operations.scripts.run.deselectAll")
                  : t("operations.scripts.run.selectAll")
              }}
            </Button>
          </div>

          <Input
            v-if="!server && servers.length > 0"
            v-model="search"
            :placeholder="t('operations.scripts.run.searchServers')"
            :aria-label="t('operations.scripts.run.searchServers')"
          />
          <div
            v-if="isLoadingServers"
            class="flex items-center justify-center py-8"
          >
            <Icon
              name="lucide:loader-2"
              class="h-6 w-6 animate-spin text-muted-foreground"
            />
          </div>

          <div
            v-else-if="servers.length === 0"
            class="rounded-lg border border-dashed p-6 text-center"
          >
            <Icon
              name="lucide:server-off"
              class="mx-auto h-8 w-8 text-muted-foreground"
            />
            <p class="mt-2 text-sm text-muted-foreground">
              {{ t("operations.scripts.run.noServers") }}
            </p>
          </div>

          <div v-else class="max-h-64 space-y-1.5 overflow-auto">
            <div
              v-for="target in visibleServers"
              :key="target.id"
              role="button"
              tabindex="0"
              class="flex cursor-pointer items-center gap-2.5 rounded-md border px-2.5 py-2 transition-colors hover:bg-muted/50"
              :class="{ 'border-primary bg-primary/5': isSelected(target.id) }"
              @keydown.enter.prevent="toggleServer(target.id)"
              @keydown.space.prevent="toggleServer(target.id)"
              @click="toggleServer(target.id)"
            >
              <Checkbox
                :model-value="isSelected(target.id)"
                :aria-label="
                  t('operations.scripts.run.selectServerAria', {
                    name: target.name,
                  })
                "
                @click.stop
                @update:model-value="toggleServer(target.id)"
              />
              <div class="flex flex-1 items-center justify-between">
                <div>
                  <p class="text-sm font-medium">{{ target.name }}</p>
                  <p class="text-xs text-muted-foreground">
                    {{ target.public_ipv4 }}
                  </p>
                </div>
                <Badge variant="outline" class="text-xs">
                  {{ getProviderLabel(target.provider) }}
                </Badge>
              </div>
            </div>
          </div>
        </div>

        <p class="text-xs text-muted-foreground">
          {{ t("operations.scripts.monitor.backgroundHint") }}
        </p>
        <p
          v-if="selectedServers.length > 0"
          class="text-sm text-muted-foreground"
        >
          {{ formatSelectedCount(selectedServers.length) }}
        </p>
      </div>

      <DialogFooter class="mt-4">
        <Button type="button" variant="outline" @click="open = false">
          {{ t("operations.scripts.common.cancel") }}
        </Button>
        <Button :disabled="!canSubmit" @click="onSubmit">
          <Icon
            v-if="isLoading"
            name="lucide:loader-2"
            class="mr-2 h-4 w-4 animate-spin"
          />
          <Icon v-else name="lucide:play" class="mr-2 h-4 w-4" />
          {{ formatRunButton(selectedServers.length) }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
