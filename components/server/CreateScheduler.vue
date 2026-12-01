<script setup lang="ts">
import { toast } from "vue-sonner";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import type { Cron, Server } from "~/types";

interface Props {
  server: Server;
  cron?: Cron;
  scriptId?: string;
  hideTrigger?: boolean;
}

const props = defineProps<Props>();
const { t } = useI18n();
const { canEdit } = useCan();
const serverId = computed(() => props.server.id);

// Server users with local user prioritized first
const serverUsers = computed(() => {
  const users = props.server.users;
  // `users.root` is the SSH login account (for example ubuntu on AWS).
  // Cron runs as the literal Unix user, so root must remain a separate choice.
  return [...new Set([users?.local, "root", users?.root, props.cron?.user])]
    .filter((value): value is string => !!value)
    .map((value) => ({ value, label: value }));
});

// Get default user (local user has priority)
const defaultUser = computed(() => serverUsers.value[0]?.value || "");
const emit = defineEmits<{
  created: [];
  updated: [];
  "update:open": [value: boolean];
}>();

const open = defineModel<boolean>("open", { default: false });
const isLoading = ref(false);
const errors = ref<Record<string, string>>({});
const confirmationDialog = ref<InstanceType<
  typeof import("~/components/shared/ConfirmationDialog.vue").default
> | null>(null);

type Source = "command" | "saved_script" | "inline_script";
interface SavedScript {
  id: string;
  name: string;
  content: string;
  run_as: "root" | "local";
}

const scripts = ref<SavedScript[]>([]);
const isLoadingScripts = ref(false);
const scriptsLoadFailed = ref(false);
const source = ref<Source>("command");
const selectedScriptId = ref("");
const scriptContent = ref("");
const useLatestVersion = ref(false);
const selectedScript = computed(() =>
  scripts.value.find((script) => script.id === selectedScriptId.value),
);
const preservesSnapshot = computed(
  () =>
    !!props.cron?.script_id &&
    props.cron.script_id === selectedScriptId.value &&
    !useLatestVersion.value,
);
const savedContent = computed(() =>
  preservesSnapshot.value
    ? props.cron?.script_content || ""
    : selectedScript.value?.content || "",
);
const missingOriginalScript = computed(
  () =>
    !!props.cron?.script_id &&
    !scripts.value.some((script) => script.id === props.cron?.script_id),
);

const loadScripts = async () => {
  isLoadingScripts.value = true;
  scriptsLoadFailed.value = false;
  try {
    const response = await $api<{ data: SavedScript[] }>("/scripts");
    scripts.value = response.data;
    if (
      !props.cron &&
      props.scriptId &&
      selectedScriptId.value === props.scriptId &&
      user.value === defaultUser.value
    ) {
      selectScript(props.scriptId);
    }
  } catch {
    scriptsLoadFailed.value = true;
  } finally {
    isLoadingScripts.value = false;
  }
};

// Form values
const command = ref(props.cron?.command || "");
const user = ref(props.cron?.user || defaultUser.value);
const frequency = ref(props.cron?.frequency || "* * * * *");
const customExpression = ref(props.cron?.expression || "");

const frequencies = computed<Record<string, string>>(() => ({
  "* * * * *": t("server.schedulerForm.everyMinute"),
  "*/5 * * * *": t("server.schedulerForm.everyFiveMinutes"),
  "*/15 * * * *": t("server.schedulerForm.everyFifteenMinutes"),
  "0 * * * *": t("server.schedulerForm.hourly"),
  "0 0 * * *": t("server.schedulerForm.daily"),
  "0 0 * * 0": t("server.schedulerForm.weekly"),
  "0 0 1 * *": t("server.schedulerForm.monthly"),
  custom: t("server.schedulerForm.customExpression"),
}));

const effectiveExpression = computed(() =>
  frequency.value === "custom"
    ? customExpression.value.trim()
    : frequency.value,
);

const canSubmit = computed(() => {
  if (
    !canEdit.value ||
    isLoading.value ||
    !user.value.trim() ||
    !effectiveExpression.value
  )
    return false;
  if (source.value === "command") return !!command.value.trim();
  if (source.value === "inline_script") return !!scriptContent.value.trim();
  return (
    !!selectedScriptId.value &&
    (preservesSnapshot.value || !!selectedScript.value)
  );
});

const resetForm = () => {
  command.value = props.cron?.command || "";
  user.value = props.cron?.user || defaultUser.value;
  source.value =
    props.cron?.source ||
    (props.cron?.script_id || props.scriptId
      ? "saved_script"
      : props.cron?.script_content
        ? "inline_script"
        : "command");
  selectedScriptId.value = props.cron?.script_id || props.scriptId || "";
  scriptContent.value = props.cron?.script_content || "";
  useLatestVersion.value = false;
  const expression = props.cron?.expression || "* * * * *";
  frequency.value = Object.hasOwn(frequencies.value, expression)
    ? expression
    : "custom";
  customExpression.value = frequency.value === "custom" ? expression : "";
  errors.value = {};
};

const selectScript = (value: unknown) => {
  selectedScriptId.value = String(value);
  useLatestVersion.value = false;
  const script = scripts.value.find(
    (item) => item.id === selectedScriptId.value,
  );
  if (script) {
    user.value =
      script.run_as === "root"
        ? "root"
        : props.server.users?.local || defaultUser.value;
  }
};

const editSnapshot = () => {
  scriptContent.value = savedContent.value;
  source.value = "inline_script";
};

const validate = () => {
  const nextErrors: Record<string, string> = {};
  if (!user.value.trim())
    nextErrors.user = t("server.schedulerForm.userRequired");
  if (!effectiveExpression.value)
    nextErrors.custom_expression = t("server.schedulerForm.customRequired");
  if (source.value === "command" && !command.value.trim())
    nextErrors.command = t("server.schedulerForm.commandRequired");
  if (
    source.value === "saved_script" &&
    (!selectedScriptId.value ||
      (!preservesSnapshot.value && !selectedScript.value))
  )
    nextErrors.script_id = t("server.schedulerForm.scriptRequired");
  if (source.value === "inline_script" && !scriptContent.value.trim())
    nextErrors.script_content = t("server.schedulerForm.contentRequired");
  errors.value = nextErrors;
  return Object.keys(nextErrors).length === 0;
};

const onSubmit = async () => {
  if (!canEdit.value || isLoading.value || !validate()) return;

  if (!confirmationDialog.value) return;

  const result = await confirmationDialog.value.show({
    title: props.cron
      ? t("server.schedulerForm.updateTitle")
      : t("server.schedulerForm.create"),
    description: props.cron
      ? t("server.schedulerForm.updateConfirm")
      : t("server.schedulerForm.createConfirm"),
    confirmText: props.cron
      ? t("server.common.update")
      : t("server.common.create"),
    cancelText: t("server.common.cancel"),
  });

  if (!result.ok) {
    toast.info(t("server.common.cancelled"));
    return;
  }
  if (!canEdit.value) return;

  isLoading.value = true;
  try {
    const payload: Record<string, unknown> = {
      user: user.value,
      expression: effectiveExpression.value,
    };
    if (source.value === "command") payload.command = command.value.trim();
    if (source.value === "inline_script")
      payload.script_content = scriptContent.value;
    // A schedule-only edit must keep the installed copy, even if the library
    // script was edited or deleted since the cron job was created.
    if (source.value === "saved_script" && !preservesSnapshot.value)
      payload.script_id = selectedScriptId.value;
    if (props.cron) {
      await $api(`/servers/${serverId.value}/crons/${props.cron.id}`, {
        // Backend route is `Put`, not `Patch` (see
        // internal/modules/server/routes.go) — sending PATCH used
        // to come back 405 Method Not Allowed and the toast just
        // said "Failed".
        method: "PUT",
        body: payload,
      });
      toast.success(t("server.schedulerForm.updated"));
      emit("updated");
    } else {
      await $api(`/servers/${serverId.value}/crons`, {
        method: "POST",
        body: payload,
      });
      toast.success(t("server.schedulerForm.created"));
      emit("created");
    }
    open.value = false;
    resetForm();
  } catch (error: unknown) {
    const err = error as {
      data?: { message?: string; errors?: Record<string, string[]> };
    };
    if (err.data?.errors) {
      errors.value = Object.fromEntries(
        Object.entries(err.data.errors).map(([field, messages]) => [
          field,
          messages[0] || "",
        ]),
      );
    }
    toast.error(err.data?.message || t("server.common.errorOccurred"));
  } finally {
    isLoading.value = false;
  }
};

watch(
  open,
  (isOpen) => {
    if (isOpen) {
      resetForm();
      void loadScripts();
    }
  },
  { immediate: true },
);
</script>

<template>
  <Dialog v-model:open="open">
    <DialogTrigger v-if="!hideTrigger && canEdit" as-child>
      <Button>
        <Icon name="lucide:plus-circle" class="mr-2 h-4 w-4" />
        {{
          cron
            ? t("server.schedulerForm.edit")
            : t("server.schedulerForm.create")
        }}
      </Button>
    </DialogTrigger>
    <DialogContent class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
      <SharedConfirmationDialog ref="confirmationDialog" />
      <DialogHeader>
        <DialogTitle>{{
          cron
            ? t("server.schedulerForm.updateTitle")
            : t("server.schedulerForm.create")
        }}</DialogTitle>
        <DialogDescription>
          {{
            cron
              ? t("server.schedulerForm.updateDescription")
              : t("server.schedulerForm.createDescription")
          }}
        </DialogDescription>
      </DialogHeader>
      <form class="grid w-full gap-4" @submit.prevent="onSubmit">
        <div class="space-y-2">
          <Label>{{ t("server.schedulerForm.source") }}</Label>
          <RadioGroup v-model="source" class="grid gap-2 sm:grid-cols-3">
            <label
              v-for="kind in [
                'command',
                'saved_script',
                'inline_script',
              ] as const"
              :key="kind"
              class="flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm"
              :class="{ 'border-primary bg-primary/5': source === kind }"
            >
              <RadioGroupItem :value="kind" />
              {{ t(`server.schedulerForm.sources.${kind}`) }}
            </label>
          </RadioGroup>
        </div>
        <div v-if="source === 'command'" class="space-y-2">
          <Label for="command">{{ t("server.schedulerForm.command") }}</Label>
          <Input
            id="command"
            v-model="command"
            placeholder="php artisan schedule:run"
          />
          <p v-if="errors.command" class="text-sm text-destructive">
            {{ errors.command }}
          </p>
        </div>

        <div v-if="source === 'saved_script'" class="space-y-2">
          <Label>{{ t("server.schedulerForm.savedScript") }}</Label>
          <div
            v-if="scriptsLoadFailed"
            class="flex items-center justify-between gap-2 rounded-md border p-3 text-sm"
            role="alert"
          >
            <p>{{ t("server.schedulerForm.scriptsLoadFailed") }}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              @click="loadScripts"
              >{{ t("server.schedulerForm.retry") }}</Button
            >
          </div>
          <Select
            :model-value="selectedScriptId"
            :disabled="isLoadingScripts"
            @update:model-value="selectScript"
          >
            <SelectTrigger :aria-label="t('server.schedulerForm.savedScript')">
              <SelectValue
                :placeholder="
                  t(
                    isLoadingScripts
                      ? 'server.schedulerForm.loadingScripts'
                      : 'server.schedulerForm.chooseScript',
                  )
                "
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-if="missingOriginalScript && cron?.script_id"
                :value="cron.script_id"
              >
                {{ cron.script_name || t("server.schedulerForm.savedCopy") }}
              </SelectItem>
              <SelectItem
                v-for="script in scripts"
                :key="script.id"
                :value="script.id"
                >{{ script.name }}</SelectItem
              >
            </SelectContent>
          </Select>
          <p
            v-if="
              !isLoadingScripts &&
              !scriptsLoadFailed &&
              scripts.length === 0 &&
              !cron?.script_id
            "
            class="text-sm text-muted-foreground"
          >
            {{ t("server.schedulerForm.noScripts") }}
          </p>
          <p v-if="errors.script_id" class="text-sm text-destructive">
            {{ errors.script_id }}
          </p>
          <template v-if="savedContent">
            <SharedCodeEditor
              :model-value="savedContent"
              language="shell"
              readonly
              :aria-label="t('server.schedulerForm.preview')"
              :fold-gutter="false"
              class="h-40"
            />
            <p class="text-xs text-muted-foreground">
              {{
                t(
                  preservesSnapshot
                    ? "server.schedulerForm.savedCopyHint"
                    : "server.schedulerForm.snapshotHint",
                )
              }}
            </p>
            <div class="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                @click="editSnapshot"
                >{{ t("server.schedulerForm.editCopy") }}</Button
              >
              <Button
                v-if="preservesSnapshot && selectedScript"
                type="button"
                size="sm"
                variant="ghost"
                @click="useLatestVersion = true"
                >{{ t("server.schedulerForm.useLatest") }}</Button
              >
            </div>
          </template>
        </div>

        <div v-if="source === 'inline_script'" class="space-y-2">
          <Label>{{ t("server.schedulerForm.scriptContent") }}</Label>
          <SharedCodeEditor
            v-model="scriptContent"
            language="shell"
            :aria-label="t('server.schedulerForm.scriptContent')"
            :fold-gutter="false"
            placeholder="#!/bin/bash&#10;set -e&#10;&#10;# Your scheduled task"
            class="h-56"
          />
          <p class="text-xs text-muted-foreground">
            {{ t("server.schedulerForm.inlineHint") }}
          </p>
          <p v-if="errors.script_content" class="text-sm text-destructive">
            {{ errors.script_content }}
          </p>
        </div>

        <div class="space-y-2">
          <Label for="user">{{ t("server.schedulerForm.user") }}</Label>
          <Select v-model="user">
            <SelectTrigger>
              <SelectValue :placeholder="t('server.common.selectUser')" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="serverUser in serverUsers"
                :key="serverUser.value"
                :value="serverUser.value"
              >
                {{ serverUser.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <p v-if="errors.user" class="text-sm text-destructive">
            {{ errors.user }}
          </p>
        </div>

        <div class="space-y-2">
          <Label>{{ t("server.schedulerForm.frequency") }}</Label>
          <RadioGroup v-model="frequency" class="grid grid-cols-2 gap-2">
            <div
              v-for="(label, value) in frequencies"
              :key="value"
              class="flex items-center space-x-2"
            >
              <RadioGroupItem :id="`freq-${value}`" :value="value" />
              <Label :for="`freq-${value}`" class="font-normal">{{
                label
              }}</Label>
            </div>
          </RadioGroup>
        </div>

        <div v-if="frequency === 'custom'" class="space-y-2">
          <Label for="custom_expression">{{
            t("server.schedulerForm.customExpression")
          }}</Label>
          <Input
            id="custom_expression"
            v-model="customExpression"
            placeholder="*/30 * * * *"
          />
          <p v-if="errors.custom_expression" class="text-sm text-destructive">
            {{ errors.custom_expression }}
          </p>
        </div>

        <p class="text-xs text-muted-foreground">
          {{ t("server.schedulerForm.timeZoneHint") }}
        </p>
        <p v-if="errors.expression" class="text-sm text-destructive">
          {{ errors.expression }}
        </p>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            :disabled="isLoading"
            @click="open = false"
            >{{ t("server.common.cancel") }}</Button
          >
          <Button type="submit" :disabled="!canSubmit">
            <Icon
              v-if="isLoading"
              name="lucide:loader-2"
              class="mr-2 h-4 w-4 animate-spin"
            />
            {{ cron ? t("server.common.update") : t("server.common.create") }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
