import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InviteMember from "../../components/settings/InviteMember.vue";
import { createI18nStub } from "../helpers/i18n";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));

vi.mock("vue-sonner", () => ({
  toast: { error: mocks.error, success: mocks.success },
}));

const mountInvite = () =>
  shallowMount(InviteMember, {
    props: { open: true, teamId: "team" },
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        Icon: true,
        Input: {
          props: ["modelValue"],
          emits: ["update:modelValue"],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        Button: { template: "<button><slot /></button>" },
      },
    },
  });

describe("team invitation form", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("$api", mocks.api);
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("watch", watch);
    vi.stubGlobal("useI18n", createI18nStub);
    vi.stubGlobal("useAuth", () => ({
      user: ref({ id: "owner", current_team_id: "team" }),
    }));
    vi.stubGlobal("useCan", () => ({ canManageTeam: ref(true) }));
    vi.stubGlobal("useApi", () => ({
      getRefreshToken: () => "session",
      getAccessToken: () => "access",
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it("clears the cancelled recipient, privileged role and validation errors before reopening", async () => {
    const wrapper = mountInvite();
    await wrapper.get('input[type="email"]').setValue("invalid-address");
    const role = wrapper.findComponent({ name: "Select" });
    role.vm.$emit("update:modelValue", "admin");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.text()).toContain("valid email");
    expect(mocks.api).not.toHaveBeenCalled();

    const cancel = wrapper
      .findAll("button")
      .find((button) => button.text() === "Cancel")!;
    await cancel.trigger("click");
    expect(wrapper.emitted("update:open")).toEqual([[false]]);
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true });

    expect(
      (wrapper.get('input[type="email"]').element as HTMLInputElement).value,
    ).toBe("");
    expect(role.props("modelValue")).toBe("member");
    expect(wrapper.text()).not.toContain("valid email");

    mocks.api.mockResolvedValueOnce({});
    await wrapper
      .get('input[type="email"]')
      .setValue("new-invitee@example.com");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.api).toHaveBeenCalledWith("/teams/team/invitations", {
      method: "POST",
      body: { email: "new-invitee@example.com", role: "member" },
    });
    wrapper.unmount();
  });

  it("reports delivery failure and refreshes the saved invitation for resend", async () => {
    mocks.api.mockRejectedValueOnce({
      data: { code: "team.invitation_email_failed" },
    });
    const wrapper = mountInvite();
    await wrapper.get('input[type="email"]').setValue("invitee@example.com");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(mocks.api).toHaveBeenCalledWith("/teams/team/invitations", {
      method: "POST",
      body: { email: "invitee@example.com", role: "member" },
    });
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining("email could not be sent"),
    );
    expect(mocks.success).not.toHaveBeenCalled();
    expect(wrapper.emitted("update:open")).toEqual([[false]]);
    expect(wrapper.emitted("invited")).toHaveLength(1);
  });

  it("keeps the form open for other failures and reports success after retry", async () => {
    mocks.api
      .mockRejectedValueOnce({ data: { message: "Invalid invitation" } })
      .mockResolvedValueOnce({});
    const wrapper = mountInvite();
    await wrapper.get('input[type="email"]').setValue("invitee@example.com");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.error).toHaveBeenCalledWith("Invalid invitation");
    expect(wrapper.emitted("invited")).toBeUndefined();
    expect(wrapper.emitted("update:open")).toBeUndefined();

    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.success).toHaveBeenCalledWith("Invitation sent");
    expect(wrapper.emitted("invited")).toHaveLength(1);
  });
});
