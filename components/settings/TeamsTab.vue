<script setup lang="ts">
import { onBeforeUnmount } from "vue";
import { toast } from "vue-sonner";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import type { Team } from "~/types";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  profile_photo_url?: string;
  role: string;
}

interface TeamInvitation {
  id: string;
  email: string;
  role: string;
  created_at: string;
}

const { user, fetchUser } = useAuth();
const { t } = useI18n();
const { setCurrentTeamId, getAccessToken, getRefreshToken } = useApi();
const { close: closeSettings } = useSettingsSheet();
const { canManageTeam } = useCan();
const { isImpersonating } = useImpersonation();
const { teams, loadTeams, updateTeam, removeTeam } = useTeams();
const { refreshActiveTeam } = useActiveTeamRefresh();

const contextUser = String(user.value?.id);
const contextTeam = String(user.value?.current_team_id);
const contextSession = getRefreshToken() || getAccessToken();
let active = true;
onBeforeUnmount(() => {
  active = false;
});
const isCurrentContext = () =>
  active &&
  contextUser === String(user.value?.id) &&
  contextTeam === String(user.value?.current_team_id) &&
  contextSession === (getRefreshToken() || getAccessToken());
const loadError = ref(false);
const logoSaving = ref(false);
const cancellingId = ref<string | null>(null);
const pendingRoles = ref<string[]>([]);
const draftRoles = ref<Record<string, string>>({});
const roleChange = ref<{
  memberId: string;
  name: string;
  from: string;
  to: string;
} | null>(null);
const isRoleDialogOpen = ref(false);
const members = ref<TeamMember[]>([]);
const invitations = ref<TeamInvitation[]>([]);
const currentTeam = ref<Team | null>(null);
const teamName = ref("");
const transferToTeamId = ref("");
const isLoading = ref(true);
const isInviteOpen = ref(false);
const isDeleteOpen = ref(false);
const isRenaming = ref(false);
const isDeleting = ref(false);
const resendingId = ref<string | null>(null);
const memberToRemove = ref<TeamMember | null>(null);
const isMembershipDialogOpen = ref(false);
const isRemovingMember = ref(false);

const roles = computed(() => [
  {
    value: "owner",
    label: t("settings.teams.roles.owner"),
    description: t("settings.teams.roles.ownerDescription"),
  },
  {
    value: "admin",
    label: t("settings.teams.roles.admin"),
    description: t("settings.teams.roles.adminDescription"),
  },
  {
    value: "editor",
    label: t("settings.teams.roles.editor"),
    description: t("settings.teams.roles.editorDescription"),
  },
  {
    value: "member",
    label: t("settings.teams.roles.member"),
    description: t("settings.teams.roles.memberDescription"),
  },
]);
const assignableRoles = computed(() =>
  roles.value.filter((role) => role.value !== "owner"),
);

const isOwner = computed(
  () =>
    isCurrentContext() &&
    canManageTeam.value &&
    currentTeam.value?.id === String(user.value?.current_team_id) &&
    currentTeam.value?.user_id === String(user.value?.id),
);
const canLeaveTeam = computed(
  () =>
    isCurrentContext() &&
    !isImpersonating.value &&
    !!user.value &&
    !!currentTeam.value &&
    currentTeam.value.id === String(user.value.current_team_id) &&
    currentTeam.value.user_id !== String(user.value.id),
);
const membershipAction = computed(() =>
  memberToRemove.value ? "removeMember" : "leaveTeam",
);
const transferTeams = computed(() =>
  teams.value.filter(
    (team) =>
      team.id !== currentTeam.value?.id &&
      (team.is_owner || team.user_id === String(user.value?.id)),
  ),
);
const canRename = computed(
  () =>
    isOwner.value &&
    Array.from(teamName.value.trim()).length >= 2 &&
    Array.from(teamName.value.trim()).length <= 255 &&
    teamName.value.trim() !== currentTeam.value?.name &&
    !isRenaming.value &&
    !isDeleting.value &&
    !logoSaving.value,
);

const errorMessage = (error: unknown, fallback: string) => {
  if (error && typeof error === "object" && "data" in error) {
    return (error as { data?: { message?: string } }).data?.message || fallback;
  }
  return fallback;
};

const fetchTeamMembers = async () => {
  if (!isCurrentContext()) return;
  isLoading.value = true;
  loadError.value = false;
  try {
    const teamId = user.value?.current_team_id;
    if (!teamId) throw new Error("No active organisation");
    const [teamResponse, membersResponse, invitationsResponse] =
      await Promise.all([
        $api<{ data: Team }>(`/teams/${teamId}`),
        $api<{ data: TeamMember[] }>(`/teams/${teamId}/members`),
        canManageTeam.value
          ? $api<{ data: TeamInvitation[] }>(`/teams/${teamId}/invitations`)
          : Promise.resolve({ data: [] as TeamInvitation[] }),
        loadTeams(),
      ]);
    if (!isCurrentContext()) return;
    currentTeam.value = teamResponse.data;
    teamName.value = teamResponse.data.name;
    members.value = membersResponse.data;
    draftRoles.value = {};
    isRoleDialogOpen.value = false;

    invitations.value = invitationsResponse.data;
    transferToTeamId.value = transferTeams.value[0]?.id || "";
  } catch {
    if (!isCurrentContext()) return;
    loadError.value = true;
    toast.error(t("settings.teams.loadFailed"));
  } finally {
    if (isCurrentContext()) isLoading.value = false;
  }
};

const logoUpdated = (team: Team) => {
  if (
    !isCurrentContext() ||
    team.id !== currentTeam.value?.id ||
    team.id !== String(user.value?.current_team_id)
  )
    return;
  // Name/logo endpoints return metadata, not live billing entitlements.
  const updated = {
    ...team,
    is_subscribed:
      user.value?.current_team?.is_subscribed ??
      currentTeam.value?.is_subscribed ??
      team.is_subscribed,
  };
  currentTeam.value = updated;
  updateTeam(updated);
  if (user.value) user.value.current_team = updated;
};

const renameTeam = async () => {
  if (!currentTeam.value || !canRename.value) return;
  isRenaming.value = true;
  try {
    const name = teamName.value.trim();
    const response = await $api<{ data: Team }>(
      `/teams/${currentTeam.value.id}`,
      {
        method: "PUT",
        body: { name },
      },
    );
    if (!isCurrentContext()) return;
    logoUpdated(response.data);
    teamName.value = response.data.name;
    toast.success(t("settings.teams.nameUpdated"));
  } catch (error) {
    if (isCurrentContext())
      toast.error(errorMessage(error, t("settings.teams.nameUpdateFailed")));
  } finally {
    isRenaming.value = false;
  }
};

const deleteTeam = async () => {
  if (
    !currentTeam.value ||
    !isOwner.value ||
    currentTeam.value.personal_team ||
    isDeleting.value ||
    isRenaming.value ||
    logoSaving.value ||
    !transferTeams.value.some((team) => team.id === transferToTeamId.value)
  )
    return;
  isDeleting.value = true;
  try {
    const deletedTeamId = currentTeam.value.id;
    const response = await $api<{ data: Team }>(`/teams/${deletedTeamId}`, {
      method: "DELETE",
      body: { transfer_to_team_id: transferToTeamId.value },
    });
    if (!isCurrentContext()) return;
    removeTeam(deletedTeamId);
    updateTeam(response.data);
    if (user.value) user.value.role = undefined;
    setCurrentTeamId(response.data.id);
    await fetchUser();
    refreshActiveTeam();
    isDeleteOpen.value = false;
    closeSettings();
    toast.success(t("settings.teams.deleted"));
    await navigateTo("/dashboard");
  } catch (error) {
    if (active)
      toast.error(errorMessage(error, t("settings.teams.deleteFailed")));
  } finally {
    isDeleting.value = false;
  }
};

const confirmMembershipChange = (member: TeamMember | null) => {
  memberToRemove.value = member;
  isMembershipDialogOpen.value = true;
};

const changeMembership = async () => {
  const teamId = currentTeam.value?.id;
  const member = memberToRemove.value;
  const memberId = member?.id ?? user.value?.id;
  if (
    !isCurrentContext() ||
    !teamId ||
    !memberId ||
    isRemovingMember.value ||
    (member ? !isOwner.value || member.role === "owner" : !canLeaveTeam.value)
  )
    return;

  const action = membershipAction.value;
  isRemovingMember.value = true;
  try {
    await $api(`/teams/${teamId}/members/${memberId}`, { method: "DELETE" });
    if (!isCurrentContext()) return;
    isMembershipDialogOpen.value = false;
    if (member) {
      members.value = members.value.filter((item) => item.id !== memberId);
    } else {
      removeTeam(teamId);
      if (user.value && String(user.value.current_team_id) === teamId) {
        user.value.role = undefined;
        user.value.current_team = undefined;
        user.value.current_team_id = null;
        setCurrentTeamId(null);
        closeSettings();
        await fetchUser();
        refreshActiveTeam();
        await navigateTo("/dashboard");
      }
    }
    toast.success(t(`settings.teams.${action}Success`));
  } catch (error) {
    if (isCurrentContext())
      toast.error(errorMessage(error, t(`settings.teams.${action}Failed`)));
  } finally {
    isRemovingMember.value = false;
  }
};

const resendInvitation = async (invitationId: string) => {
  if (
    !isCurrentContext() ||
    !canManageTeam.value ||
    resendingId.value ||
    cancellingId.value ||
    !invitations.value.some((invitation) => invitation.id === invitationId)
  )
    return;
  resendingId.value = invitationId;
  try {
    await $api(
      `/teams/${currentTeam.value?.id}/invitations/${invitationId}/resend`,
      {
        method: "POST",
      },
    );
    if (isCurrentContext()) toast.success(t("settings.teams.invitationResent"));
  } catch (error) {
    if (!isCurrentContext()) return;
    const code = (error as { data?: { code?: string } } | null)?.data?.code;
    toast.error(
      t(
        code === "team.invitation_email_failed"
          ? "settings.teamDialogs.invitationDeliveryFailed"
          : "settings.teams.invitationResendFailed",
      ),
    );
  } finally {
    resendingId.value = null;
  }
};

const cancelInvitation = async (invitationId: string) => {
  if (
    !isCurrentContext() ||
    !canManageTeam.value ||
    cancellingId.value ||
    resendingId.value ||
    !invitations.value.some((invitation) => invitation.id === invitationId)
  )
    return;
  cancellingId.value = invitationId;
  try {
    await $api(`/teams/${currentTeam.value?.id}/invitations/${invitationId}`, {
      method: "DELETE",
    });
    if (!isCurrentContext()) return;
    invitations.value = invitations.value.filter(
      (invitation) => invitation.id !== invitationId,
    );
    toast.success(t("settings.teams.invitationCancelled"));
  } catch {
    if (isCurrentContext())
      toast.error(t("settings.teams.invitationCancelFailed"));
  } finally {
    cancellingId.value = null;
  }
};

const hasRoleDraft = (member: TeamMember) =>
  !!draftRoles.value[member.id] && draftRoles.value[member.id] !== member.role;

const selectMemberRole = (memberId: string, role: string) => {
  const member = members.value.find((item) => item.id === memberId);
  if (
    !isOwner.value ||
    !member ||
    member.role === "owner" ||
    pendingRoles.value.includes(memberId) ||
    isRemovingMember.value ||
    !assignableRoles.value.some((item) => item.value === role)
  )
    return;
  if (role === member.role) delete draftRoles.value[memberId];
  else draftRoles.value[memberId] = role;
};

const confirmRoleChange = (member: TeamMember) => {
  if (
    !isOwner.value ||
    !hasRoleDraft(member) ||
    member.role === "owner" ||
    pendingRoles.value.length ||
    isRemovingMember.value
  )
    return;
  roleChange.value = {
    memberId: member.id,
    name: member.name,
    from: member.role,
    to: draftRoles.value[member.id],
  };
  isRoleDialogOpen.value = true;
};

const updateMemberRole = async () => {
  const change = roleChange.value;
  if (!isRoleDialogOpen.value || !change) return;
  const { memberId, to: role } = change;
  const member = members.value.find((item) => item.id === memberId);
  if (
    !isOwner.value ||
    !member ||
    member.role === "owner" ||
    member.role === role ||
    member.role !== change.from ||
    draftRoles.value[memberId] !== role ||
    isRemovingMember.value ||
    pendingRoles.value.includes(memberId) ||
    !assignableRoles.value.some((item) => item.value === role)
  )
    return;
  pendingRoles.value.push(memberId);
  try {
    await $api(`/teams/${currentTeam.value?.id}/members/${memberId}`, {
      method: "PUT",
      body: { role },
    });
    if (!isCurrentContext()) return;
    member.role = role;
    delete draftRoles.value[memberId];
    isRoleDialogOpen.value = false;
    toast.success(t("settings.teams.roleUpdated"));
  } catch {
    if (isCurrentContext()) toast.error(t("settings.teams.roleUpdateFailed"));
  } finally {
    pendingRoles.value = pendingRoles.value.filter((id) => id !== memberId);
  }
};

const getMemberInitials = (name: string) =>
  name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

const isCurrentUser = (memberId: string) => memberId === String(user.value?.id);

const roleLabel = (role: string) =>
  roles.value.find((item) => item.value === role)?.label || role;

onMounted(fetchTeamMembers);
</script>

<template>
  <div class="divide-y">
    <div v-if="isLoading" class="flex items-center justify-center px-6 py-12">
      <Icon
        name="lucide:loader-2"
        class="h-6 w-6 animate-spin text-muted-foreground"
      />
    </div>

    <div v-else-if="loadError" role="alert" class="space-y-3 px-6 py-8">
      <p class="text-sm text-muted-foreground">
        {{ t("settings.teams.loadFailed") }}
      </p>
      <Button variant="outline" @click="fetchTeamMembers">{{
        t("settings.teams.retry")
      }}</Button>
    </div>
    <template v-else-if="currentTeam">
      <div class="px-6 pb-6">
        <SettingsOrganisationLogoPicker
          v-if="isOwner"
          :team="currentTeam"
          :disabled="!isOwner || isDeleting || isRenaming"
          @busy="logoSaving = $event"
          @updated="logoUpdated"
        >
          <form @submit.prevent="renameTeam">
            <div
              class="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"
            >
              <Label for="team-name">{{ t("settings.teams.teamName") }}</Label>
              <span class="text-xs text-muted-foreground">
                {{ t("settings.teams.memberCount", { count: members.length }) }}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <Input
                id="team-name"
                v-model="teamName"
                class="min-w-0 flex-1"
                minlength="2"
                maxlength="255"
              />
              <Button type="submit" class="shrink-0" :disabled="!canRename">
                <Icon
                  v-if="isRenaming"
                  name="lucide:loader-2"
                  class="mr-2 h-4 w-4 animate-spin"
                />
                {{ t("settings.teams.save") }}
              </Button>
            </div>
          </form>
        </SettingsOrganisationLogoPicker>
        <div v-else class="flex items-center gap-4">
          <SharedOrganisationAvatar
            :name="currentTeam.name"
            :src="
              currentTeam.has_logo || currentTeam.image_path
                ? currentTeam.image_url
                : null
            "
            class="!h-16 !w-16 shrink-0"
          />
          <div class="min-w-0">
            <p class="text-xs text-muted-foreground">
              {{ t("common.organisations.label") }}
            </p>
            <h2 class="truncate text-lg font-semibold">
              {{ currentTeam.name }}
            </h2>
            <p class="mt-1 text-xs text-muted-foreground">
              {{ t("settings.teams.memberCount", { count: members.length }) }}
            </p>
          </div>
        </div>
      </div>

      <div class="px-6 py-6 first:pt-0">
        <div
          class="mb-4 flex items-start justify-between gap-3 sm:items-center"
        >
          <div class="min-w-0">
            <h3 class="text-base font-semibold">
              {{ t("settings.teams.membersTitle") }}
            </h3>
            <p class="text-sm text-muted-foreground">
              {{ t("settings.teams.membersDescription") }}
            </p>
          </div>
          <Button
            v-if="canManageTeam"
            variant="outline"
            size="sm"
            class="shrink-0"
            @click="isInviteOpen = true"
          >
            <Icon name="lucide:plus" class="mr-1.5 h-4 w-4" />
            {{ t("settings.teams.invite") }}
          </Button>
        </div>

        <div class="divide-y overflow-hidden rounded-lg border">
          <div
            v-for="member in members"
            :key="member.id"
            :data-member-id="member.id"
            class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2"
          >
            <div class="flex min-w-0 items-center gap-2.5">
              <Avatar class="h-8 w-8 shrink-0">
                <AvatarImage
                  v-if="member.profile_photo_url"
                  :src="member.profile_photo_url"
                />
                <AvatarFallback class="text-xs">{{
                  getMemberInitials(member.name)
                }}</AvatarFallback>
              </Avatar>
              <div class="min-w-0">
                <div class="flex flex-wrap items-baseline gap-x-1.5">
                  <span class="break-words text-sm font-medium">{{
                    member.name
                  }}</span>
                  <span
                    v-if="isCurrentUser(member.id)"
                    class="text-xs text-muted-foreground"
                  >
                    {{ t("settings.teams.you") }}
                  </span>
                </div>
                <span class="block break-all text-xs text-muted-foreground">{{
                  member.email
                }}</span>
              </div>
            </div>

            <div
              class="flex flex-wrap items-center gap-2"
              :class="
                member.role === 'owner'
                  ? 'justify-end'
                  : 'col-span-2 pl-[42px] sm:col-span-1 sm:justify-end sm:pl-0'
              "
            >
              <Badge v-if="member.role === 'owner'" variant="secondary">{{
                roleLabel(member.role)
              }}</Badge>
              <Select
                v-else
                :model-value="draftRoles[member.id] || member.role"
                :disabled="
                  !isOwner ||
                  pendingRoles.includes(member.id) ||
                  isRemovingMember
                "
                @update:model-value="
                  (value) => selectMemberRole(member.id, value as string)
                "
              >
                <SelectTrigger
                  class="h-8 w-24 text-xs sm:w-28"
                  :aria-label="
                    t('settings.teams.memberRole', { name: member.name })
                  "
                  ><SelectValue
                /></SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="role in assignableRoles"
                    :key="role.value"
                    :value="role.value"
                  >
                    {{ role.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Button
                v-if="isOwner && hasRoleDraft(member)"
                size="sm"
                class="h-8 min-w-16 px-2.5 text-xs"
                :disabled="pendingRoles.includes(member.id) || isRemovingMember"
                :aria-label="
                  t('settings.teams.saveMemberRole', { name: member.name })
                "
                @click="confirmRoleChange(member)"
              >
                {{ t("settings.teams.save") }}
              </Button>
              <Button
                v-else-if="
                  isOwner &&
                  !isCurrentUser(member.id) &&
                  member.role !== 'owner'
                "
                variant="ghost"
                size="sm"
                class="h-8 min-w-16 px-2.5 text-xs text-destructive hover:text-destructive"
                :disabled="pendingRoles.includes(member.id) || isRemovingMember"
                :aria-label="
                  t('settings.teams.removeMemberTitle', { name: member.name })
                "
                @click="confirmMembershipChange(member)"
              >
                {{ t("settings.teams.removeMember") }}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="invitations.length > 0" class="px-6 py-6">
        <h3 class="mb-4 text-base font-semibold">
          {{ t("settings.teams.pendingInvitations") }}
        </h3>
        <div class="space-y-2">
          <div
            v-for="invitation in invitations"
            :key="invitation.id"
            class="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-start sm:justify-between"
          >
            <div class="flex min-w-0 items-start gap-3">
              <Avatar class="h-8 w-8 shrink-0">
                <AvatarFallback class="text-xs">
                  {{ invitation.email[0].toUpperCase() }}
                </AvatarFallback>
              </Avatar>
              <div class="min-w-0">
                <span class="block break-all text-sm font-medium">{{
                  invitation.email
                }}</span>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" class="text-xs capitalize">{{
                    roleLabel(invitation.role)
                  }}</Badge>
                  <span class="text-xs text-muted-foreground">{{
                    t("settings.teams.pending")
                  }}</span>
                </div>
              </div>
            </div>
            <div
              v-if="canManageTeam"
              class="flex shrink-0 flex-wrap items-center gap-1 pl-8 sm:pl-0"
            >
              <Button
                variant="ghost"
                size="sm"
                :disabled="resendingId !== null || cancellingId !== null"
                @click="resendInvitation(invitation.id)"
              >
                <Icon
                  :name="
                    resendingId === invitation.id
                      ? 'lucide:loader-2'
                      : 'lucide:send'
                  "
                  class="mr-1 h-3.5 w-3.5"
                  :class="{ 'animate-spin': resendingId === invitation.id }"
                />
                {{ t("settings.teams.resend") }}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-destructive hover:text-destructive"
                :disabled="resendingId !== null || cancellingId !== null"
                @click="cancelInvitation(invitation.id)"
              >
                {{ t("settings.teams.cancel") }}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <p
        v-if="canManageTeam && invitations.length === 0"
        class="px-6 py-6 text-sm text-muted-foreground"
      >
        {{ t("settings.teams.noPendingInvitations") }}
      </p>
      <div class="px-6 py-6">
        <div class="space-y-4">
          <div
            v-for="role in roles"
            :key="role.value"
            class="grid grid-cols-[120px_1fr] gap-4 text-sm"
          >
            <span class="font-medium">{{ role.label }}</span>
            <span class="text-muted-foreground">{{ role.description }}</span>
          </div>
        </div>
      </div>

      <div v-if="isOwner && !currentTeam?.personal_team" class="px-6 pt-6">
        <div
          class="flex items-start justify-between gap-4 rounded-lg border border-destructive/30 p-4"
        >
          <div>
            <h3 class="text-sm font-semibold">
              {{ t("settings.teams.deleteTitle") }}
            </h3>
            <p class="mt-1 text-sm text-muted-foreground">
              {{ t("settings.teams.deleteDescription") }}
            </p>
          </div>
          <Button
            variant="destructive"
            :disabled="
              transferTeams.length === 0 ||
              logoSaving ||
              isRenaming ||
              isDeleting
            "
            @click="isDeleteOpen = true"
          >
            {{ t("settings.teams.deleteTitle") }}
          </Button>
        </div>
      </div>
      <div v-if="canLeaveTeam" class="flex justify-end px-6 pt-6">
        <Button variant="destructive" @click="confirmMembershipChange(null)">
          {{ t("settings.teams.leaveTeam") }}
        </Button>
      </div>
    </template>

    <SettingsInviteMember
      v-model:open="isInviteOpen"
      :team-id="currentTeam?.id"
      @invited="fetchTeamMembers"
    />

    <AlertDialog
      :open="isRoleDialogOpen"
      @update:open="!pendingRoles.length && (isRoleDialogOpen = $event)"
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            t("settings.teams.changeRoleTitle")
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{
              t("settings.teams.changeRoleDescription", {
                name: roleChange?.name,
                from: roleLabel(roleChange?.from || ""),
                to: roleLabel(roleChange?.to || ""),
              })
            }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel :disabled="!!pendingRoles.length">{{
            t("settings.teams.cancel")
          }}</AlertDialogCancel>
          <Button :disabled="!!pendingRoles.length" @click="updateMemberRole">
            <Icon
              v-if="pendingRoles.length"
              name="lucide:loader-2"
              class="mr-2 h-4 w-4 animate-spin"
            />
            {{ t("settings.teams.confirmRoleChange") }}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog
      :open="isMembershipDialogOpen"
      @update:open="!isRemovingMember && (isMembershipDialogOpen = $event)"
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            t(`settings.teams.${membershipAction}Title`, {
              name: memberToRemove?.name || currentTeam?.name,
            })
          }}</AlertDialogTitle>
          <AlertDialogDescription>{{
            t(`settings.teams.${membershipAction}Description`)
          }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel :disabled="isRemovingMember">{{
            t("settings.teams.cancel")
          }}</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            :disabled="isRemovingMember"
            @click="changeMembership"
          >
            {{ t(`settings.teams.${membershipAction}`) }}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog
      :open="isDeleteOpen"
      @update:open="!isDeleting && (isDeleteOpen = $event)"
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            t("settings.teams.deleteDialogTitle", { name: currentTeam?.name })
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ t("settings.teams.deleteDialogDescription") }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div class="space-y-2 py-2">
          <Label for="transfer-team">{{
            t("settings.teams.transferTo")
          }}</Label>
          <select
            id="transfer-team"
            v-model="transferToTeamId"
            :disabled="isDeleting"
            class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <option
              v-for="team in transferTeams"
              :key="team.id"
              :value="team.id"
            >
              {{ team.name
              }}{{
                team.personal_team ? ` ${t("settings.teams.personal")}` : ""
              }}
            </option>
          </select>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel :disabled="isDeleting">{{
            t("settings.teams.cancel")
          }}</AlertDialogCancel>
          <AlertDialogAction
            class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            :disabled="!transferToTeamId || isDeleting"
            @click.prevent="deleteTeam"
          >
            <Icon
              v-if="isDeleting"
              name="lucide:loader-2"
              class="mr-2 h-4 w-4 animate-spin"
            />
            {{ t("settings.teams.transferAndDelete") }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
