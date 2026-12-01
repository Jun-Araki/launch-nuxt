<script setup lang="ts">
import type { ProvisioningScript } from "~/utils/provisioningScripts";

interface SavedScript {
  id: string;
  name: string;
  content: string;
  run_as: "root" | "local";
}

const props = defineProps<{ disabled?: boolean }>();
const scripts = defineModel<ProvisioningScript[]>({ default: () => [] });
const { t } = useI18n();
const available = ref<SavedScript[]>([]);
const loading = ref(false);
const loadError = ref(false);

const fetchScripts = async () => {
  loading.value = true;
  loadError.value = false;
  try {
    const response = await $api<{ data: SavedScript[] }>("/scripts");
    available.value = response.data;
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
};

const add = (saved: boolean) => {
  if (props.disabled || scripts.value.length >= 20) return;
  scripts.value = [
    ...scripts.value,
    saved
      ? { script_id: "" }
      : {
          name: "",
          run_as: "root",
          content: "#!/usr/bin/env bash\nset -euo pipefail\n\n",
        },
  ];
};

const update = (index: number, patch: Partial<ProvisioningScript>) => {
  scripts.value = scripts.value.map((script, i) =>
    i === index ? { ...script, ...patch } : script,
  );
};

const remove = (index: number) => {
  scripts.value = scripts.value.filter((_, i) => i !== index);
};

const move = (index: number, offset: number) => {
  const next = [...scripts.value];
  const target = index + offset;
  if (target < 0 || target >= next.length) return;
  [next[index], next[target]] = [next[target], next[index]];
  scripts.value = next;
};

const selected = (script: ProvisioningScript) =>
  available.value.find((item) => item.id === script.script_id);
onMounted(fetchScripts);
</script>

<template>
  <section class="min-w-0 space-y-4 rounded-lg border p-4">
    <div class="space-y-1">
      <h3 class="flex items-center gap-2 text-sm font-semibold">
        <Icon name="lucide:terminal-square" class="h-4 w-4" />
        {{ t("server.create.setupScripts.title") }}
        <span class="font-normal text-muted-foreground">{{
          t("server.create.setupScripts.optional")
        }}</span>
      </h3>
      <p class="text-xs leading-relaxed text-muted-foreground">
        {{ t("server.create.setupScripts.description") }}
      </p>
    </div>

    <div
      v-if="loadError"
      role="alert"
      class="flex items-center justify-between gap-2 text-xs text-destructive"
    >
      {{ t("server.create.setupScripts.loadError") }}
      <Button type="button" variant="ghost" size="sm" @click="fetchScripts">{{
        t("server.create.setupScripts.retry")
      }}</Button>
    </div>

    <fieldset
      v-for="(script, index) in scripts"
      :key="index"
      :disabled="disabled"
      class="min-w-0 space-y-3 rounded-md border bg-muted/20 p-3"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium"
          >{{ index + 1 }}.
          {{
            script.script_id !== undefined
              ? t("server.create.setupScripts.savedScript")
              : t("server.create.setupScripts.inlineScript")
          }}</span
        >
        <div class="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :disabled="disabled || index === 0"
            :aria-label="t('server.create.setupScripts.moveUp')"
            @click="move(index, -1)"
            ><Icon name="lucide:arrow-up" class="h-4 w-4"
          /></Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :disabled="disabled || index === scripts.length - 1"
            :aria-label="t('server.create.setupScripts.moveDown')"
            @click="move(index, 1)"
            ><Icon name="lucide:arrow-down" class="h-4 w-4"
          /></Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            :disabled="disabled"
            :aria-label="t('server.create.setupScripts.remove')"
            @click="remove(index)"
            ><Icon name="lucide:x" class="h-4 w-4"
          /></Button>
        </div>
      </div>
      <template v-if="script.script_id !== undefined">
        <Select
          :model-value="script.script_id"
          :disabled="disabled || loading"
          @update:model-value="update(index, { script_id: String($event) })"
        >
          <SelectTrigger
            :aria-label="t('server.create.setupScripts.selectScript')"
            ><SelectValue
              :placeholder="t('server.create.setupScripts.selectScript')"
          /></SelectTrigger>
          <SelectContent
            ><SelectItem
              v-for="item in available"
              :key="item.id"
              :value="item.id"
              >{{ item.name }}</SelectItem
            ></SelectContent
          >
        </Select>
        <template v-if="selected(script)">
          <p class="text-xs text-muted-foreground">
            {{ t("server.create.setupScripts.runAs") }}:
            {{
              selected(script)?.run_as === "root"
                ? t("server.create.setupScripts.root")
                : t("server.create.setupScripts.local")
            }}
          </p>
          <SharedCodeEditor
            :model-value="selected(script)?.content || ''"
            language="shell"
            readonly
            :aria-label="t('server.create.setupScripts.preview')"
            class="h-40"
          />
        </template>
      </template>
      <template v-else>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1">
            <Label :for="`setup-script-name-${index}`">{{
              t("server.create.setupScripts.name")
            }}</Label
            ><Input
              :id="`setup-script-name-${index}`"
              :model-value="script.name"
              maxlength="255"
              :placeholder="t('server.create.setupScripts.namePlaceholder')"
              @update:model-value="update(index, { name: String($event) })"
            />
          </div>
          <div class="space-y-1">
            <Label>{{ t("server.create.setupScripts.runAs") }}</Label
            ><Select
              :model-value="script.run_as"
              :disabled="disabled"
              @update:model-value="
                update(index, { run_as: $event as 'root' | 'local' })
              "
              ><SelectTrigger
                :aria-label="t('server.create.setupScripts.runAs')"
                ><SelectValue /></SelectTrigger
              ><SelectContent
                ><SelectItem value="root">{{
                  t("server.create.setupScripts.root")
                }}</SelectItem
                ><SelectItem value="local">{{
                  t("server.create.setupScripts.local")
                }}</SelectItem></SelectContent
              ></Select
            >
          </div>
        </div>
        <SharedCodeEditor
          :model-value="script.content || ''"
          language="shell"
          :disabled="disabled"
          :aria-label="t('server.create.setupScripts.content')"
          class="h-52"
          @update:model-value="update(index, { content: $event })"
        />
      </template>
    </fieldset>

    <div class="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        :disabled="
          disabled || loading || available.length === 0 || scripts.length >= 20
        "
        @click="add(true)"
        ><Icon name="lucide:library" class="mr-2 h-4 w-4" />{{
          t("server.create.setupScripts.addSaved")
        }}</Button
      >
      <Button
        type="button"
        variant="outline"
        size="sm"
        :disabled="disabled || scripts.length >= 20"
        @click="add(false)"
        ><Icon name="lucide:plus" class="mr-2 h-4 w-4" />{{
          t("server.create.setupScripts.addInline")
        }}</Button
      >
    </div>
    <p
      v-if="!loading && !loadError && available.length === 0"
      class="text-xs text-muted-foreground"
    >
      {{ t("server.create.setupScripts.emptyLibrary") }}
    </p>
    <p v-if="scripts.length" class="text-xs text-muted-foreground">
      {{ t("server.create.setupScripts.snapshotHint") }}
    </p>
  </section>
</template>
