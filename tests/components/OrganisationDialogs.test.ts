import { shallowMount } from "@vue/test-utils";
import { ref, computed } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateTeam from "../../components/settings/CreateTeam.vue";
import InviteMember from "../../components/settings/InviteMember.vue";
import { createI18nStub, translateForLocale } from "../helpers/i18n";
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  updateTeam: vi.fn(),
}));
vi.mock("vue-sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));
const user = ref({ id: "owner", current_team_id: "org" });
const canManage = ref(true),
  impersonating = ref(false);
const stubs = Object.fromEntries(
  [
    "Dialog",
    "DialogContent",
    "DialogHeader",
    "DialogFooter",
    "DialogTitle",
    "DialogDescription",
    "DialogTrigger",
    "Button",
    "Input",
    "Label",
    "Select",
    "SelectTrigger",
    "SelectContent",
    "SelectItem",
    "SelectValue",
  ].map((name) => [name, { template: "<div><slot /></div>" }]),
);
const mountCreate = () =>
  shallowMount(CreateTeam, {
    props: { open: true },
    global: { stubs: { ...stubs, Icon: true } },
  });
const mountInvite = () =>
  shallowMount(InviteMember, {
    props: { open: true, teamId: "org" },
    global: { stubs: { ...stubs, Icon: true } },
  });
const state = (
  wrapper: ReturnType<typeof mountCreate> | ReturnType<typeof mountInvite>,
) =>
  (wrapper.vm.$ as unknown as { setupState: Record<string, unknown> })
    .setupState;
const set = (
  wrapper: ReturnType<typeof mountCreate> | ReturnType<typeof mountInvite>,
  key: string,
  value: unknown,
) => {
  (
    wrapper.vm.$ as unknown as {
      devtoolsRawSetupState: Record<string, { value: unknown }>;
    }
  ).devtoolsRawSetupState[key].value = value;
};
const submit = async (
  wrapper: ReturnType<typeof mountCreate> | ReturnType<typeof mountInvite>,
) => {
  await (state(wrapper).onSubmit as () => Promise<void>)();
};
beforeEach(() => {
  user.value = { id: "owner", current_team_id: "org" };
  canManage.value = true;
  impersonating.value = false;
  mocks.api
    .mockReset()
    .mockResolvedValue({ data: { id: "new-org", name: "New organisation" } });
  mocks.updateTeam.mockReset();
  mocks.success.mockReset();
  mocks.error.mockReset();
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("$api", mocks.api);
  vi.stubGlobal("useI18n", () => createI18nStub());
  vi.stubGlobal("useAuth", () => ({ user }));
  vi.stubGlobal("useTeams", () => ({ updateTeam: mocks.updateTeam }));
  vi.stubGlobal("useCan", () => ({ canManageTeam: canManage }));
  vi.stubGlobal("useImpersonation", () => ({ isImpersonating: impersonating }));
  vi.stubGlobal("useApi", () => ({
    getRefreshToken: () => `session-${user.value.id}`,
    getAccessToken: () => `access-${user.value.id}`,
  }));
});
afterEach(() => vi.unstubAllGlobals());
describe("organisation creation", () => {
  it.each(["", "A", " ", "x".repeat(256)])(
    "rejects invalid name %s",
    async (name) => {
      const w = mountCreate();
      set(w, "name", name);
      await submit(w);
      expect(mocks.api).not.toHaveBeenCalled();
      w.unmount();
    },
  );
  it("trims a valid name, updates the shared organisation cache and emits created", async () => {
    const w = mountCreate();
    set(w, "name", "  New organisation  ");
    await submit(w);
    expect(mocks.api).toHaveBeenCalledWith("/teams", {
      method: "POST",
      body: { name: "New organisation" },
    });
    expect(mocks.updateTeam).toHaveBeenCalledWith({
      id: "new-org",
      name: "New organisation",
    });
    expect(w.emitted("created")).toHaveLength(1);
    w.unmount();
  });
  it("blocks duplicate submits and ignores results after account changes", async () => {
    let finish!: (result: unknown) => void;
    mocks.api.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const w = mountCreate();
    set(w, "name", "New organisation");
    const pending = submit(w);
    await submit(w);
    expect(mocks.api).toHaveBeenCalledOnce();
    user.value = { id: "other", current_team_id: "other-org" };
    finish({ data: { id: "new-org" } });
    await pending;
    expect(mocks.updateTeam).not.toHaveBeenCalled();
    expect(w.emitted("created")).toBeUndefined();
    w.unmount();
  });
  it("prevents creation while impersonating", async () => {
    impersonating.value = true;
    const w = mountCreate();
    set(w, "name", "Valid organisation");
    await submit(w);
    expect(mocks.api).not.toHaveBeenCalled();
    w.unmount();
  });
});
describe("organisation invitations", () => {
  it("trims the email and uses the current organisation", async () => {
    const w = mountInvite();
    set(w, "email", " colleague@example.com ");
    await submit(w);
    expect(mocks.api).toHaveBeenCalledWith("/teams/org/invitations", {
      method: "POST",
      body: { email: "colleague@example.com", role: "member" },
    });
    w.unmount();
  });
  it("rejects arbitrary roles and invalid emails", async () => {
    const w = mountInvite();
    set(w, "email", "bad");
    await submit(w);
    set(w, "email", "colleague@example.com");
    set(w, "role", "owner");
    await submit(w);
    expect(mocks.api).not.toHaveBeenCalled();
    w.unmount();
  });
  it("guards permissions and stale organisation targets", async () => {
    const w = mountInvite();
    set(w, "email", "colleague@example.com");
    canManage.value = false;
    await submit(w);
    canManage.value = true;
    user.value.current_team_id = "other-org";
    await submit(w);
    expect(mocks.api).not.toHaveBeenCalled();
    w.unmount();
  });
  it("refreshes invitations when delivery fails after the invitation is saved", async () => {
    mocks.api.mockRejectedValue({
      data: { code: "team.invitation_email_failed" },
    });
    const w = mountInvite();
    set(w, "email", "colleague@example.com");
    await submit(w);
    expect(w.emitted("invited")).toHaveLength(1);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining("invitation was saved"),
    );
    w.unmount();
  });
});
describe("organisation translation interpolation", () => {
  it.each(["en", "ja"] as const)(
    "preserves team names in %s switch and GitHub messages",
    (locale) => {
      for (const key of [
        "common.teams.switched",
        "settings.connections.gitAccess.destination",
        "settings.connections.gitAccess.selectTitle",
        "settings.connections.gitAccess.destinationHelp",
        "settings.connections.gitAccess.acknowledge",
        "settings.connections.gitAccess.disconnectDescription",
        "settings.connections.gitAccess.removeDescription",
      ]) {
        expect(
          translateForLocale(locale, key, {
            team: "Studio",
            account: "GitHub",
            repositories: "repo",
          }),
        ).toContain("Studio");
      }
    },
  );
});
