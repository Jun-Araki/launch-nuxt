<script setup lang="ts">
import { watch } from "vue";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "~/components/ui/dropdown-menu";
const { user } = useAuth();
const { teams } = useTeams();
const isSwitching = useState("teams.switching", () => false);
const { t } = useI18n();
const { open } = useSettingsSheet();
const menuOpen = ref(false);
const createOpen = ref(false);
const trigger = ref<HTMLButtonElement | null>(null);
watch(createOpen, (isOpen) => {
  if (!isOpen) requestAnimationFrame(() => trigger.value?.focus());
});
const current = computed(
  () =>
    teams.value.find(
      (team) => team.id === String(user.value?.current_team_id),
    ) || user.value?.current_team,
);
const create = () => {
  menuOpen.value = false;
  createOpen.value = true;
};
</script>
<template>
  <DropdownMenu v-model:open="menuOpen">
    <DropdownMenuTrigger as-child>
      <button
        ref="trigger"
        type="button"
        class="group flex min-w-0 max-w-full items-center rounded-lg p-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :data-expanded="menuOpen || isSwitching"
        :aria-label="
          isSwitching
            ? t('common.organisations.switching')
            : `${t('common.organisations.switch')}: ${current?.name || ''}`
        "
        :disabled="isSwitching"
        :aria-busy="isSwitching"
      >
        <SharedOrganisationAvatar
          :name="current?.name"
          :src="
            current?.has_logo || current?.image_path ? current?.image_url : null
          "
        />
        <span
          class="flex min-w-0 max-w-0 overflow-hidden opacity-0 transition-[max-width,opacity] duration-200 ease-out group-focus-visible:max-w-48 group-focus-visible:opacity-100 group-data-[expanded=true]:max-w-48 group-data-[expanded=true]:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:group-hover:max-w-48 [@media(hover:hover)]:group-hover:opacity-100"
          aria-hidden="true"
        >
          <span class="flex min-w-0 items-center gap-2 pl-2">
            <span class="max-w-40 truncate text-sm font-medium">{{
              current?.name || t("common.organisations.select")
            }}</span>
            <Icon
              :name="
                isSwitching ? 'lucide:loader-2' : 'lucide:chevrons-up-down'
              "
              :class="{ 'animate-spin': isSwitching }"
              class="h-3.5 w-3.5 shrink-0 text-muted-foreground"
            />
          </span>
        </span>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="start"
      class="w-72"
      @close-auto-focus="createOpen && $event.preventDefault()"
    >
      <DropdownMenuLabel class="text-xs text-muted-foreground">{{
        t("common.organisations.yours")
      }}</DropdownMenuLabel>
      <div class="max-h-72 overflow-y-auto">
        <SharedTeamSwitcher @create-team="create" />
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="open('teams')">
        <Icon name="lucide:settings-2" class="mr-2 h-4 w-4" />{{
          t("common.organisations.manage")
        }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
  <SettingsCreateTeam v-model:open="createOpen" />
</template>
