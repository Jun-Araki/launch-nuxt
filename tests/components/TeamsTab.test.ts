import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, onMounted, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Team } from "~/types";
import TeamsTab from "../../components/settings/TeamsTab.vue";
import { createI18nStub } from "../helpers/i18n";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  fetchUser: vi.fn(),
  setCurrentTeamId: vi.fn(),
  closeSettings: vi.fn(),
  navigateTo: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  reconnect: vi.fn(),
}));

vi.mock("vue-sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));

const user = ref<{
  id: string;
  current_team_id: string | null;
  role?: string;
  current_team?: Team;
}>({
  id: "owner",
  current_team_id: "source",
  role: "owner",
});
const impersonating = ref(false);
const sessionToken = ref("session");
const canManageTeam = ref(true);
const teamsRefreshKey = ref(0);
const teamsState = ref([] as Array<typeof source>);
const source = {
  id: "source",
  user_id: "owner",
  name: "Source",
  personal_team: false,
  is_owner: true,
};
const destination = {
  id: "destination",
  user_id: "owner",
  name: "Personal",
  personal_team: true,
  is_owner: true,
};
const member = {
  id: "member",
  name: "Team Member",
  email: "member@example.com",
  role: "member",
};
const owner = {
  id: "owner",
  name: "Team Owner",
  email: "owner@example.com",
  role: "owner",
};
const invitation = {
  id: "invite",
  email: "pending@example.com",
  role: "editor",
  created_at: "",
};

interface TeamsTabState {
  fetchTeamMembers: () => Promise<void>;
  assignableRoles: Array<{ value: string }>;
  cancelInvitation: (invitationId: string) => Promise<void>;
  deleteTeam: () => Promise<void>;
  invitations: (typeof invitation)[];
  isDeleting: boolean;
  isLoading: boolean;
  isRenaming: boolean;
  renameTeam: () => Promise<void>;
  resendInvitation: (invitationId: string) => Promise<void>;
  resendingId: string | null;
  transferToTeamId: string;
  members: (typeof member)[];
  draftRoles: Record<string, string>;
  isRoleDialogOpen: boolean;
  selectMemberRole: (memberId: string, role: string) => void;
  confirmRoleChange: (target: typeof member) => void;
  updateMemberRole: () => Promise<void>;
}

const setupState = (wrapper: ReturnType<typeof mountTab>) =>
  (wrapper.vm.$ as unknown as { setupState: TeamsTabState }).setupState;

const requestRoleChange = (
  wrapper: ReturnType<typeof mountTab>,
  memberId: string,
  role: string,
) => {
  const state = setupState(wrapper);
  state.selectMemberRole(memberId, role);
  const target = state.members.find((item) => item.id === memberId);
  if (target) state.confirmRoleChange(target);
};

const saveRole = async (
  wrapper: ReturnType<typeof mountTab>,
  memberId: string,
  role: string,
) => {
  requestRoleChange(wrapper, memberId, role);
  await setupState(wrapper).updateMemberRole();
};

const setSetupRef = (
  wrapper: ReturnType<typeof mountTab>,
  key: string,
  value: unknown,
) => {
  (
    wrapper.vm.$ as unknown as {
      devtoolsRawSetupState: Record<string, { value: unknown }>;
    }
  ).devtoolsRawSetupState[key].value = value;
};

const mountTab = () =>
  shallowMount(TeamsTab, {
    global: {
      stubs: {
        Icon: true,
        SharedOrganisationAvatar: true,
        SettingsInviteMember: true,
        SettingsOrganisationLogoPicker: {
          name: "SettingsOrganisationLogoPicker",
          template: "<div><slot /></div>",
        },
        Avatar: { template: "<div><slot /></div>" },
        AvatarFallback: { template: "<div><slot /></div>" },
        AvatarImage: true,
        Badge: { template: "<span><slot /></span>" },
        Button: { template: "<button><slot /></button>" },
        Input: {
          props: ["modelValue"],
          emits: ["update:modelValue"],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        Label: { template: "<label><slot /></label>" },
        Select: {
          name: "Select",
          props: ["modelValue", "disabled"],
          emits: ["update:modelValue"],
          template: "<div><slot /></div>",
        },
        SelectContent: { template: "<div><slot /></div>" },
        SelectItem: { template: "<div><slot /></div>" },
        SelectTrigger: { template: "<div><slot /></div>" },
        SelectValue: true,
        AlertDialog: {
          name: "AlertDialog",
          props: ["open"],
          template: '<div v-if="open" role="alertdialog"><slot /></div>',
        },
        AlertDialogAction: { template: "<button><slot /></button>" },
        AlertDialogCancel: { template: "<button><slot /></button>" },
        AlertDialogContent: { template: "<div><slot /></div>" },
        AlertDialogDescription: { template: "<p><slot /></p>" },
        AlertDialogFooter: { template: "<div><slot /></div>" },
        AlertDialogHeader: { template: "<div><slot /></div>" },
        AlertDialogTitle: { template: "<h2><slot /></h2>" },
      },
    },
  });

describe("team settings", () => {
  beforeEach(() => {
    user.value = { id: "owner", current_team_id: "source", role: "owner" };
    impersonating.value = false;
    sessionToken.value = "session";
    canManageTeam.value = true;
    member.role = "member";
    source.name = "Source";
    teamsRefreshKey.value = 0;
    teamsState.value = [source, destination];
    mocks.api
      .mockReset()
      .mockImplementation(
        (
          url: string,
          options?: { method?: string; body?: { name?: string } },
        ) => {
          if (
            url === "/teams/source" &&
            options?.method === "PUT" &&
            options.body
          ) {
            return Promise.resolve({
              data: { ...source, name: options.body.name },
            });
          }
          if (url === "/teams/source" && options?.method === "DELETE") {
            return Promise.resolve({ data: destination });
          }
          if (url === "/teams/source") return Promise.resolve({ data: source });
          if (url === "/teams/source/members")
            return Promise.resolve({ data: [owner, member] });
          if (url === "/teams/source/invitations") {
            return Promise.resolve({ data: [invitation] });
          }
          if (url === "/teams")
            return Promise.resolve({ data: [source, destination] });
          return Promise.resolve({ data: null });
        },
      );
    mocks.fetchUser.mockReset().mockResolvedValue(undefined);
    mocks.setCurrentTeamId.mockReset();
    mocks.closeSettings.mockReset();
    mocks.navigateTo.mockReset().mockResolvedValue(undefined);
    mocks.success.mockReset();
    mocks.error.mockReset();
    mocks.reconnect.mockReset();
    vi.stubGlobal("$api", mocks.api);
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("onMounted", onMounted);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("useAuth", () => ({ user, fetchUser: mocks.fetchUser }));
    vi.stubGlobal("useI18n", createI18nStub);
    vi.stubGlobal("useApi", () => ({
      setCurrentTeamId: mocks.setCurrentTeamId,
      getAccessToken: () => sessionToken.value,
      getRefreshToken: () => sessionToken.value,
    }));
    vi.stubGlobal("useSettingsSheet", () => ({ close: mocks.closeSettings }));
    vi.stubGlobal("useCan", () => ({ canManageTeam }));
    vi.stubGlobal("useImpersonation", () => ({
      isImpersonating: impersonating,
    }));
    vi.stubGlobal("useTeams", () => ({
      teams: teamsState,
      loadTeams: vi.fn().mockResolvedValue(teamsState.value),
      updateTeam: (team: typeof source) => {
        const index = teamsState.value.findIndex((item) => item.id === team.id);
        if (index === -1) teamsState.value.push(team);
        else teamsState.value[index] = team;
      },
      removeTeam: (teamId: string) => {
        teamsState.value = teamsState.value.filter(
          (team) => team.id !== teamId,
        );
      },
    }));
    vi.stubGlobal("useActiveTeamRefresh", () => ({
      refreshActiveTeam: () => {
        mocks.reconnect();
        teamsRefreshKey.value++;
      },
    }));
    vi.stubGlobal("useState", () => teamsRefreshKey);
    vi.stubGlobal("navigateTo", mocks.navigateTo);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads owner controls, members, invitations, and transfer destinations", async () => {
    const wrapper = mountTab();
    await flushPromises();
    expect(wrapper.get<HTMLInputElement>("#team-name").element.value).toBe(
      source.name,
    );
    expect(wrapper.text()).toContain("Team Member");
    expect(wrapper.text()).toContain("pending@example.com");
    expect(setupState(wrapper).transferToTeamId).toBe("destination");
    expect(
      setupState(wrapper).assignableRoles.map((role) => role.value),
    ).toEqual(["admin", "editor", "member"]);
  });

  it("renames the current team and refreshes the user", async () => {
    const wrapper = mountTab();
    await flushPromises();
    await wrapper.get("#team-name").setValue("  Renamed  ");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.api).toHaveBeenCalledWith("/teams/source", {
      method: "PUT",
      body: { name: "Renamed" },
    });
    expect(mocks.success).toHaveBeenCalledWith("Organisation name updated");
    expect(teamsState.value.find((team) => team.id === "source")?.name).toBe(
      "Renamed",
    );
  });

  it("transfers resources before deleting and switches team context", async () => {
    const wrapper = mountTab();
    await flushPromises();
    await setupState(wrapper).deleteTeam();
    expect(mocks.api).toHaveBeenCalledWith("/teams/source", {
      method: "DELETE",
      body: { transfer_to_team_id: "destination" },
    });
    expect(mocks.setCurrentTeamId).toHaveBeenCalledWith("destination");
    expect(mocks.fetchUser).toHaveBeenCalled();
    expect(mocks.closeSettings).toHaveBeenCalled();
    expect(mocks.navigateTo).toHaveBeenCalledWith("/dashboard");
    expect(teamsRefreshKey.value).toBe(1);
  });

  it("manages invitations and member roles", async () => {
    const wrapper = mountTab();
    await flushPromises();
    await setupState(wrapper).resendInvitation("invite");
    await saveRole(wrapper, "member", "editor");
    await setupState(wrapper).cancelInvitation("invite");
    expect(mocks.success).toHaveBeenCalledWith("Invitation resent");
    expect(mocks.success).toHaveBeenCalledWith("Role updated");
    expect(mocks.success).toHaveBeenCalledWith("Invitation cancelled");
    expect(setupState(wrapper).invitations).toEqual([]);
  });

  it("stages a selected role, replaces Remove with Save, and requires confirmation", async () => {
    const wrapper = mountTab();
    await flushPromises();
    mocks.api.mockClear();
    const row = wrapper.get('[data-member-id="member"]');
    row
      .findComponent({ name: "Select" })
      .vm.$emit("update:modelValue", "admin");
    await flushPromises();
    expect(member.role).toBe("member");
    expect(mocks.api).not.toHaveBeenCalled();
    expect(row.find('button[aria-label^="Remove"]').exists()).toBe(false);
    await row
      .get('button[aria-label="Save role for Team Member"]')
      .trigger("click");
    expect(mocks.api).not.toHaveBeenCalled();
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(dialog.text()).toContain("Change Team Member from Member to Admin?");
    await dialog
      .findAll("button")
      .find((button) => button.text() === "Confirm change")!
      .trigger("click");
    await flushPromises();
    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(mocks.api).toHaveBeenCalledWith("/teams/source/members/member", {
      method: "PUT",
      body: { role: "admin" },
    });
    expect(member.role).toBe("admin");
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect(row.find('button[aria-label^="Remove"]').exists()).toBe(true);
  });

  it("keeps a cancelled draft and restores Remove when the original role is selected", async () => {
    const wrapper = mountTab();
    await flushPromises();
    mocks.api.mockClear();
    requestRoleChange(wrapper, "member", "editor");
    await flushPromises();
    // AlertDialog emits this when Cancel or Escape dismisses it.
    wrapper
      .findAllComponents({ name: "AlertDialog" })[0]
      .vm.$emit("update:open", false);
    await flushPromises();
    await setupState(wrapper).updateMemberRole();
    expect(mocks.api).not.toHaveBeenCalled();
    expect(member.role).toBe("member");
    expect(setupState(wrapper).draftRoles.member).toBe("editor");
    setupState(wrapper).selectMemberRole("member", "member");
    await flushPromises();
    expect(
      wrapper.find('button[aria-label="Save role for Team Member"]').exists(),
    ).toBe(false);
    expect(wrapper.find('button[aria-label^="Remove"]').exists()).toBe(true);
  });

  it("retains the draft and confirmation after failure so it can be retried", async () => {
    const wrapper = mountTab();
    await flushPromises();
    mocks.api.mockClear().mockRejectedValueOnce(new Error("failed"));
    await saveRole(wrapper, "member", "editor");
    expect(member.role).toBe("member");
    expect(setupState(wrapper).draftRoles.member).toBe("editor");
    expect(setupState(wrapper).isRoleDialogOpen).toBe(true);
    await setupState(wrapper).updateMemberRole();
    expect(member.role).toBe("editor");
    expect(setupState(wrapper).isRoleDialogOpen).toBe(false);
    expect(setupState(wrapper).draftRoles.member).toBeUndefined();
  });

  it.each(["organisation", "account", "session", "permissions", "member-role"])(
    "does not save a stale confirmation after %s changes",
    async (context) => {
      const wrapper = mountTab();
      await flushPromises();
      mocks.api.mockClear();
      requestRoleChange(wrapper, "member", "editor");
      if (context === "organisation")
        user.value.current_team_id = "destination";
      if (context === "account") user.value.id = "someone-else";
      if (context === "session") sessionToken.value = "new-session";
      if (context === "permissions") canManageTeam.value = false;
      if (context === "member-role") member.role = "admin";
      await setupState(wrapper).updateMemberRole();
      expect(mocks.api).not.toHaveBeenCalled();
    },
  );

  it("ignores a role response after switching organisation", async () => {
    const wrapper = mountTab();
    await flushPromises();
    let resolve!: (value: unknown) => void;
    mocks.api.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = saveRole(wrapper, "member", "editor");
    user.value.current_team_id = "destination";
    resolve({ data: null });
    await pending;
    expect(member.role).toBe("member");
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("keeps confirmation open and locks its controls while saving", async () => {
    const wrapper = mountTab();
    await flushPromises();
    mocks.api.mockClear();
    let resolve!: (value: unknown) => void;
    mocks.api.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = saveRole(wrapper, "member", "editor");
    await flushPromises();
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(
      dialog
        .findAll("button")
        .every((button) => button.attributes("disabled") !== undefined),
    ).toBe(true);
    wrapper
      .findAllComponents({ name: "AlertDialog" })[0]
      .vm.$emit("update:open", false);
    expect(setupState(wrapper).isRoleDialogOpen).toBe(true);
    await setupState(wrapper).updateMemberRole();
    expect(mocks.api).toHaveBeenCalledTimes(1);
    resolve({ data: null });
    await pending;
    expect(setupState(wrapper).isRoleDialogOpen).toBe(false);
  });

  it("saves only the confirmed member and preserves other role drafts", async () => {
    const wrapper = mountTab();
    await flushPromises();
    const other = {
      id: "other",
      name: "Other Member",
      email: "other@example.com",
      role: "member",
    };
    setupState(wrapper).members.push(other);
    setupState(wrapper).selectMemberRole("other", "admin");
    mocks.api.mockClear();
    await saveRole(wrapper, "member", "editor");
    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(mocks.api).toHaveBeenCalledWith("/teams/source/members/member", {
      method: "PUT",
      body: { role: "editor" },
    });
    expect(other.role).toBe("member");
    expect(setupState(wrapper).draftRoles.other).toBe("admin");
  });

  it.each(["success", "failure"])(
    "ignores late %s after settings unmounts",
    async (outcome) => {
      const wrapper = mountTab();
      await flushPromises();
      let resolve!: (value: unknown) => void;
      let reject!: (reason: Error) => void;
      mocks.api.mockImplementationOnce(
        () =>
          new Promise((done, fail) => {
            resolve = done;
            reject = fail;
          }),
      );
      const pending = saveRole(wrapper, "member", "editor");
      wrapper.unmount();
      if (outcome === "success") resolve({ data: null });
      else reject(new Error("late failure"));
      await pending;
      expect(member.role).toBe("member");
      expect(mocks.success).not.toHaveBeenCalled();
      expect(mocks.error).not.toHaveBeenCalled();
    },
  );

  it("keeps a member on failure and removes them after a confirmed retry", async () => {
    const wrapper = mountTab();
    await flushPromises();
    expect(wrapper.findAll('button[aria-label^="Remove"]')).toHaveLength(1);
    await wrapper
      .get('button[aria-label="Remove Team Member?"]')
      .trigger("click");
    expect(mocks.api).not.toHaveBeenCalledWith("/teams/source/members/member", {
      method: "DELETE",
    });
    const confirm = () =>
      wrapper
        .get('[role="alertdialog"]')
        .findAll("button")
        .at(-1)!
        .trigger("click");
    mocks.api.mockRejectedValueOnce(new Error("removal failed"));
    await confirm();
    await flushPromises();
    expect(mocks.error).toHaveBeenCalledWith("Failed to remove member");
    expect(wrapper.text()).toContain("Team Member");
    await confirm();
    await flushPromises();
    expect(mocks.api).toHaveBeenCalledWith("/teams/source/members/member", {
      method: "DELETE",
    });
    expect(wrapper.text()).not.toContain("Team Member");
    expect(mocks.success).toHaveBeenCalledWith("Member removed");
    expect(mocks.navigateTo).not.toHaveBeenCalled();
  });

  it("leaves the current team and refreshes the fallback context", async () => {
    user.value = { id: "member", current_team_id: "source", role: "member" };
    canManageTeam.value = false;
    mocks.fetchUser.mockImplementationOnce(async () => {
      expect(user.value.role).toBeUndefined();
      user.value.current_team_id = "destination";
      return user.value;
    });
    const wrapper = mountTab();
    await flushPromises();
    expect(wrapper.findAll('button[aria-label^="Remove"]')).toHaveLength(0);
    const leave = wrapper
      .findAll("button")
      .find((button) => button.text() === "Leave organisation")!;
    await leave.trigger("click");
    const confirm = () =>
      wrapper
        .get('[role="alertdialog"]')
        .findAll("button")
        .at(-1)!
        .trigger("click");
    mocks.api.mockRejectedValueOnce(new Error("leave failed"));
    await confirm();
    await flushPromises();
    expect(mocks.error).toHaveBeenCalledWith("Failed to leave organisation");
    expect(user.value.current_team_id).toBe("source");
    await confirm();
    await flushPromises();
    expect(mocks.api).toHaveBeenCalledWith("/teams/source/members/member", {
      method: "DELETE",
    });
    expect(teamsState.value).toEqual([destination]);
    expect(mocks.setCurrentTeamId).toHaveBeenCalledWith(null);
    expect(user.value.current_team_id).toBe("destination");
    expect(mocks.closeSettings).toHaveBeenCalled();
    expect(teamsRefreshKey.value).toBe(1);
    expect(mocks.navigateTo).toHaveBeenCalledWith("/dashboard");
    expect(mocks.success).toHaveBeenCalledWith("You left the organisation");
  });

  it("hides membership changes in a read-only session", async () => {
    user.value = { id: "member", current_team_id: "source", role: "member" };
    impersonating.value = true;
    canManageTeam.value = false;
    const wrapper = mountTab();
    await flushPromises();
    expect(wrapper.findAll('button[aria-label^="Remove"]')).toHaveLength(0);
    expect(wrapper.text()).not.toContain("Leave organisation");
  });

  it("reports a failed resend and keeps the invitation available for retry", async () => {
    const wrapper = mountTab();
    await flushPromises();
    const resend = wrapper
      .findAll("button")
      .find((button) => button.text() === "Resend")!;
    mocks.api.mockRejectedValueOnce({
      data: { code: "team.invitation_email_failed" },
    });
    await resend.trigger("click");
    await flushPromises();
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining("email could not be sent"),
    );
    expect(mocks.success).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain(invitation.email);
    await resend.trigger("click");
    await flushPromises();
    expect(mocks.success).toHaveBeenCalledWith("Invitation resent");
  });

  it("surfaces API messages and resets loading states", async () => {
    const wrapper = mountTab();
    await flushPromises();
    setSetupRef(wrapper, "teamName", "Renamed");
    mocks.api.mockRejectedValueOnce({ data: { message: "Rename failed" } });
    await setupState(wrapper).renameTeam();
    expect(mocks.error).toHaveBeenCalledWith("Rename failed");
    expect(setupState(wrapper).isRenaming).toBe(false);

    mocks.api.mockRejectedValueOnce(new Error("delete"));
    await setupState(wrapper).deleteTeam();
    expect(mocks.error).toHaveBeenCalledWith("Failed to delete organisation");
    expect(setupState(wrapper).isDeleting).toBe(false);
  });

  it("handles team settings and member-management failures", async () => {
    mocks.api.mockRejectedValueOnce(new Error("load"));
    const wrapper = mountTab();
    await flushPromises();
    expect(mocks.error).toHaveBeenCalledWith(
      "Failed to load organisation settings",
    );
    expect(setupState(wrapper).isLoading).toBe(false);

    await setupState(wrapper).fetchTeamMembers();
    mocks.api.mockRejectedValueOnce(new Error("resend"));
    await setupState(wrapper).resendInvitation("invite");
    expect(mocks.error).toHaveBeenCalledWith("Failed to resend invitation");
    expect(setupState(wrapper).resendingId).toBeNull();

    mocks.api.mockRejectedValueOnce(new Error("cancel"));
    await setupState(wrapper).cancelInvitation("invite");
    expect(mocks.error).toHaveBeenCalledWith("Failed to cancel invitation");

    mocks.api.mockRejectedValueOnce(new Error("role"));
    await saveRole(wrapper, "member", "editor");
    expect(mocks.error).toHaveBeenCalledWith("Failed to update role");
  });
  it("does not fetch invitations or allow mutations for read-only users", async () => {
    canManageTeam.value = false;
    const wrapper = mountTab();
    await flushPromises();
    expect(mocks.api).not.toHaveBeenCalledWith("/teams/source/invitations");
    expect(wrapper.find("#team-name").exists()).toBe(false);
    mocks.api.mockClear();
    setSetupRef(wrapper, "teamName", "Forbidden rename");
    await setupState(wrapper).renameTeam();
    await setupState(wrapper).deleteTeam();
    await setupState(wrapper).resendInvitation("invite");
    await setupState(wrapper).cancelInvitation("invite");
    await saveRole(wrapper, "member", "admin");
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("rejects personal deletion and invalid transfer targets", async () => {
    const wrapper = mountTab();
    await flushPromises();
    mocks.api.mockClear();
    setSetupRef(wrapper, "transferToTeamId", "foreign");
    await setupState(wrapper).deleteTeam();
    setSetupRef(wrapper, "transferToTeamId", "destination");
    setSetupRef(wrapper, "currentTeam", { ...source, personal_team: true });
    await setupState(wrapper).deleteTeam();
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("does not accept a late rename response after switching organisation", async () => {
    const wrapper = mountTab();
    await flushPromises();
    setSetupRef(wrapper, "teamName", "Renamed");
    let resolve!: (value: unknown) => void;
    mocks.api.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = setupState(wrapper).renameTeam();
    user.value.current_team_id = "destination";
    resolve({ data: { ...source, name: "Renamed" } });
    await pending;
    expect(teamsState.value.find((team) => team.id === "source")?.name).toBe(
      "Source",
    );
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("shows retry when invitations fail for an owner", async () => {
    const original = mocks.api.getMockImplementation()!;
    mocks.api.mockImplementation((url, options) =>
      url.endsWith("/invitations")
        ? Promise.reject(new Error("offline"))
        : original(url, options),
    );
    const wrapper = mountTab();
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    mocks.api.mockImplementation(original);
    await setupState(wrapper).fetchTeamMembers();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it("blocks duplicate role updates and owner reassignment", async () => {
    const wrapper = mountTab();
    await flushPromises();
    mocks.api.mockClear();
    await saveRole(wrapper, "owner", "member");
    await saveRole(wrapper, "member", "owner");
    expect(mocks.api).not.toHaveBeenCalled();
    let resolve!: (value: unknown) => void;
    mocks.api.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = saveRole(wrapper, "member", "editor");
    await saveRole(wrapper, "member", "admin");
    expect(mocks.api).toHaveBeenCalledTimes(1);
    resolve({ data: null });
    await pending;
  });
  it("preserves paid entitlements after rename and logo changes", async () => {
    const wrapper = mountTab();
    await flushPromises();
    user.value.current_team = { ...source, is_subscribed: true } as Team;
    setSetupRef(wrapper, "teamName", "Renamed");
    mocks.api.mockResolvedValueOnce({
      data: { ...source, name: "Renamed", is_subscribed: false },
    });
    await setupState(wrapper).renameTeam();
    expect(user.value.current_team.is_subscribed).toBe(true);
    wrapper
      .findComponent({ name: "SettingsOrganisationLogoPicker" })
      .vm.$emit("updated", {
        ...source,
        has_logo: true,
        image_url: "data:image/png;base64,logo",
        is_subscribed: false,
      });
    await flushPromises();
    expect(user.value.current_team.is_subscribed).toBe(true);
  });
});
