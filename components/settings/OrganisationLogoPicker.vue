<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from "vue";
import { toast } from "vue-sonner";
import { Button } from "~/components/ui/button";
import type { Team } from "~/types";

const props = defineProps<{ team: Team; disabled?: boolean }>();
const emit = defineEmits<{ updated: [team: Team]; busy: [busy: boolean] }>();
const { t } = useI18n();
const inputId = useId();
const input = ref<HTMLInputElement | null>(null);
const selected = ref<File | null>(null);
const preview = ref<string | null>(null);
const error = ref("");
const saving = ref(false);
let version = 0;
let active = true;
const reset = () => {
  error.value = "";
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = null;
  selected.value = null;
  if (input.value) input.value.value = "";
};
watch(
  () => props.team.id,
  () => {
    version++;
    reset();
    error.value = "";
  },
);
onBeforeUnmount(() => {
  active = false;
  version++;
  reset();
  emit("busy", false);
});
const selectFile = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file || saving.value || props.disabled) return;
  reset();
  error.value = "";
  if (!["image/png", "image/jpeg"].includes(file.type)) {
    error.value = t("settings.teams.logoInvalid");
    return;
  }
  if (file.size === 0 || file.size > 2 * 1024 * 1024) {
    error.value = t("settings.teams.logoTooLarge");
    return;
  }
  selected.value = file;
  preview.value = URL.createObjectURL(file);
};
const save = async (remove = false) => {
  if (props.disabled || saving.value || (!remove && !selected.value)) return;
  const requestVersion = version;
  const teamId = props.team.id;
  saving.value = true;
  emit("busy", true);
  error.value = "";
  try {
    const body = new FormData();
    if (!remove) body.append("logo", selected.value!);
    const response = await $api<{ data: Team }>(`/teams/${teamId}/logo`, {
      method: remove ? "DELETE" : "POST",
      ...(remove ? {} : { body }),
    });
    if (!active || requestVersion !== version) return;
    emit("updated", response.data);
    reset();
    toast.success(
      t(remove ? "settings.teams.logoRemoved" : "settings.teams.logoUpdated"),
    );
  } catch {
    if (active && requestVersion === version)
      error.value = t("settings.teams.logoSaveFailed");
  } finally {
    if (active) {
      saving.value = false;
      emit("busy", false);
    }
  }
};
</script>

<template>
  <div class="space-y-3">
    <label :for="inputId" class="text-sm font-medium">{{
      t("settings.teams.logo")
    }}</label>
    <div class="flex flex-wrap items-center gap-4">
      <SharedOrganisationAvatar
        :name="team.name"
        :src="
          preview || (team.has_logo || team.image_path ? team.image_url : null)
        "
        class="!h-16 !w-16"
      />
      <div class="space-y-2">
        <input
          :id="inputId"
          ref="input"
          type="file"
          accept="image/png,image/jpeg"
          class="sr-only"
          :disabled="disabled || saving"
          :aria-describedby="`${inputId}-help`"
          @change="selectFile"
        >
        <div class="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            :disabled="disabled || saving"
            @click="input?.click()"
          >
            <Icon name="lucide:image-plus" class="mr-2 h-4 w-4" />{{
              t("settings.teams.chooseLogo")
            }}
          </Button>
          <Button
            v-if="selected"
            type="button"
            size="sm"
            :disabled="disabled || saving"
            @click="save()"
          >
            <Icon
              v-if="saving"
              name="lucide:loader-2"
              class="mr-2 h-4 w-4 animate-spin"
            />{{ t("settings.teams.saveLogo") }}
          </Button>
          <Button
            v-if="selected"
            type="button"
            variant="ghost"
            size="sm"
            :disabled="saving"
            @click="reset"
            >{{ t("settings.teams.cancel") }}</Button
          >
          <Button
            v-else-if="team.has_logo || team.image_path"
            type="button"
            variant="ghost"
            size="sm"
            :disabled="disabled || saving"
            @click="save(true)"
            >{{ t("settings.teams.removeLogo") }}</Button
          >
        </div>
        <p :id="`${inputId}-help`" class="text-xs text-muted-foreground">
          {{ t("settings.teams.logoHelp") }}
        </p>
        <p
          v-if="selected"
          class="max-w-64 truncate text-xs text-muted-foreground"
        >
          {{ selected.name }}
        </p>
      </div>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive">
      {{ error }}
    </p>
  </div>
</template>
