<script setup lang="ts">
import { onBeforeUnmount, watch } from "vue";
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
import type { Team } from "~/types";

const emit = defineEmits<{ created: [] }>();
const { t } = useI18n();
const { updateTeam } = useTeams();
const { user, fetchUser } = useAuth();
const { isImpersonating } = useImpersonation();
const { getAccessToken, getRefreshToken } = useApi();
let active = true;
onBeforeUnmount(() => {
  active = false;
});

const open = defineModel<boolean>("open", { default: false });
const isLoading = ref(false);
const name = ref("");
const trimmedName = computed(() => name.value.trim());
const nameLength = computed(() => Array.from(trimmedName.value).length);
const validName = computed(
  () => nameLength.value >= 2 && nameLength.value <= 255,
);

const canSubmit = computed(() => {
  return validName.value && !isLoading.value && !isImpersonating.value;
});

watch(open, (isOpen) => {
  if (!isOpen) name.value = "";
});

const onSubmit = async () => {
  if (!canSubmit.value || !user.value) return;
  const userId = user.value.id;
  const session = getRefreshToken() || getAccessToken();
  const isCurrent = () =>
    active &&
    user.value?.id === userId &&
    session === (getRefreshToken() || getAccessToken());

  isLoading.value = true;
  try {
    const { data: team } = await $api<{ data: Team }>("/teams", {
      method: "POST",
      body: { name: trimmedName.value },
    });
    if (!isCurrent()) return;
    updateTeam(team);
    toast.success(t("settings.teamDialogs.created"));
    open.value = false;
    emit("created");
    if (!user.value?.current_team_id) {
      try {
        await $api(`/teams/${team.id}/switch`, { method: "POST" });
        if (!isCurrent()) return;
        await fetchUser();
      } catch {
        if (isCurrent()) toast.error(t("common.teams.switchFailed"));
      }
    }
  } catch (error: unknown) {
    if (!isCurrent()) return;
    if (error && typeof error === "object" && "data" in error) {
      const fetchError = error as { data?: { message?: string } };
      toast.error(
        fetchError.data?.message || t("settings.teamDialogs.createFailed"),
      );
    } else {
      toast.error(t("settings.teamDialogs.createFailed"));
    }
  } finally {
    isLoading.value = false;
  }
};
</script>

<template>
  <Dialog :open="open" @update:open="!isLoading && (open = $event)">
    <DialogTrigger v-if="$slots.default" as-child>
      <slot />
    </DialogTrigger>
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t("settings.teamDialogs.createTitle") }}</DialogTitle>
        <DialogDescription>
          {{ t("settings.teamDialogs.createDescription") }}
        </DialogDescription>
      </DialogHeader>

      <form class="grid w-full gap-4" @submit.prevent="onSubmit">
        <div class="space-y-2">
          <Label for="create-organisation-name">{{
            t("settings.teamDialogs.teamName")
          }}</Label>
          <Input
            id="create-organisation-name"
            v-model="name"
            :disabled="isLoading"
            :placeholder="t('settings.teamDialogs.teamNamePlaceholder')"
            autocomplete="off"
            :aria-invalid="nameLength > 0 && !validName"
          />
          <p
            v-if="nameLength > 0 && !validName"
            class="text-sm text-destructive"
          >
            {{ t("settings.teamDialogs.nameLength") }}
          </p>
        </div>

        <DialogFooter class="mt-4 sm:justify-start">
          <Button type="submit" :disabled="!canSubmit">
            <Icon
              v-if="isLoading"
              name="lucide:loader-2"
              class="mr-2 h-4 w-4 animate-spin"
            />
            {{ t("settings.teamDialogs.create") }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
