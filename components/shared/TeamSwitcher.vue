<script setup lang="ts">
import { nextTick } from "vue";
import { Check, Plus } from "lucide-vue-next";
import { toast } from "vue-sonner";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
} from "~/components/ui/dropdown-menu";
import type { Team, User } from "~/types";
import { duplicateTeamNames, teamQualifier } from "~/utils/teams";

const { user, fetchUser } = useAuth();
const { t } = useI18n();
const { setCurrentTeamId, getRefreshToken, getAccessToken } = useApi();
const { refreshActiveTeam } = useActiveTeamRefresh();
const { teams, loading, loadTeams } = useTeams();
const emit = defineEmits<{ createTeam: [] }>();
const { isImpersonating } = useImpersonation();
const isSwitching = useState("teams.switching", () => false);
const loadFailed = ref(false);
const repeatedNames = computed(() => duplicateTeamNames(teams.value));

const localizedTeamQualifier = (team: Team) => {
  const [qualifier, suffix] = teamQualifier(
    team,
    String(user.value?.id || ""),
    repeatedNames.value,
  ).split(" · ");
  const qualifierKey = qualifier.toLowerCase();
  const label = ["personal", "owned", "joined"].includes(qualifierKey)
    ? t(`common.teams.${qualifierKey}`)
    : qualifier;
  return suffix ? `${label} · ${suffix}` : label;
};

const fetchTeams = async () => {
  loadFailed.value = false;
  try {
    await loadTeams();
  } catch {
    loadFailed.value = true;
    toast.error(t("common.teams.loadFailed"));
  }
};

const switchTeam = async (teamId: string) => {
  if (
    isImpersonating.value ||
    isSwitching.value ||
    (teamId === String(user.value?.current_team_id) && !!user.value?.role)
  )
    return;
  isSwitching.value = true;
  const userId = user.value?.id;
  const session = getRefreshToken() || getAccessToken();
  const isCurrent = () =>
    userId === user.value?.id &&
    session === (getRefreshToken() || getAccessToken());
  const team = teams.value.find((item) => item.id === teamId);
  try {
    const { data: switchedUser } = await $api<{ data: User }>(
      `/teams/${teamId}/switch`,
      { method: "POST" },
    );
    if (!isCurrent()) return;
    // The old team's role must not authorize controls against the new team.
    if (user.value) {
      user.value.role = undefined;
      user.value.current_team_id = teamId;
      // List metadata has no live billing entitlements. Use the switch result
      // or leave subscription status unknown until the user refresh completes.
      user.value.current_team =
        switchedUser?.current_team?.id === teamId
          ? switchedUser.current_team
          : undefined;
    }
    setCurrentTeamId(teamId);
    // Let Nuxt publish the team cookie before fetchUser captures its context.
    await nextTick();
    if (!isCurrent()) return;
    const updatedUser = await fetchUser();
    if (!isCurrent()) return;
    if (!updatedUser) throw new Error("Could not load the selected team");
    refreshActiveTeam();
    await navigateTo("/dashboard");
    toast.success(
      t("common.teams.switched", {
        team: team?.name || t("common.teams.defaultName"),
      }),
    );
  } catch {
    if (isCurrent()) toast.error(t("common.teams.switchFailed"));
  } finally {
    isSwitching.value = false;
  }
};

void fetchTeams();
</script>

<template>
  <div v-if="loading" class="flex items-center justify-center py-2">
    <Icon
      name="lucide:loader-2"
      class="h-3 w-3 animate-spin text-muted-foreground"
    />
  </div>
  <div v-else-if="loadFailed" class="space-y-2 p-2 text-sm">
    <p class="text-muted-foreground">{{ t("common.teams.loadFailed") }}</p>
    <button
      type="button"
      class="rounded px-2 py-1 text-sm underline focus-visible:ring-2"
      @click="fetchTeams"
    >
      {{ t("common.organisations.retry") }}
    </button>
  </div>
  <template v-else>
    <DropdownMenuGroup>
      <DropdownMenuItem
        v-for="team in teams"
        :key="team.id"
        :disabled="isSwitching || isImpersonating"
        class="cursor-pointer justify-between gap-2 rounded-md px-2 py-1.5 text-sm"
        @select="switchTeam(team.id)"
      >
        <SharedOrganisationAvatar
          :name="team.name"
          :src="team.has_logo || team.image_path ? team.image_url : null"
        />
        <span class="min-w-0 flex-1">
          <span class="block truncate">{{ team.name }}</span>
          <span class="block truncate text-[11px] text-muted-foreground">
            {{ localizedTeamQualifier(team) }}
          </span>
        </span>
        <Check
          v-if="team.id === String(user?.current_team_id)"
          class="h-3.5 w-3.5 text-primary"
        />
      </DropdownMenuItem>
      <DropdownMenuItem
        :disabled="isSwitching || isImpersonating"
        class="cursor-pointer gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground"
        @select="emit('createTeam')"
      >
        <Plus class="h-3.5 w-3.5" />
        <span>{{ t("common.teams.new") }}</span>
      </DropdownMenuItem>
    </DropdownMenuGroup>
  </template>
</template>
