import { shallowMount } from "@vue/test-utils";
import { computed, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrganisationSwitcher from "../../components/shared/OrganisationSwitcher.vue";
import { createI18nStub } from "../helpers/i18n";

describe("organisation switcher", () => {
  beforeEach(() => {
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useState", (_key: string, init: () => unknown) =>
      ref(init()),
    );
    vi.stubGlobal("useAuth", () => ({
      user: ref({ current_team_id: "studio" }),
    }));
    vi.stubGlobal("useTeams", () => ({
      teams: ref([{ id: "studio", name: "Karthick Studio" }]),
    }));
    vi.stubGlobal("useI18n", createI18nStub);
    vi.stubGlobal("useSettingsSheet", () => ({ open: vi.fn() }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps focus in creation and returns it to the switcher after closing", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0),
    );
    const wrapper = shallowMount(OrganisationSwitcher, {
      attachTo: document.body,
      global: {
        renderStubDefaultSlot: true,
        stubs: {
          Icon: true,
          SharedOrganisationAvatar: true,
          SharedTeamSwitcher: {
            name: "TeamSwitcher",
            emits: ["create-team"],
            template: "<div />",
          },
          SettingsCreateTeam: {
            name: "CreateTeam",
            props: ["open"],
            emits: ["update:open"],
            template: '<input v-if="open" data-create-name />',
          },
        },
      },
    });
    const trigger = wrapper.get("button").element as HTMLButtonElement;
    trigger.focus();
    wrapper.findComponent({ name: "TeamSwitcher" }).vm.$emit("create-team");
    await wrapper.vm.$nextTick();
    const input = wrapper.get("input").element as HTMLInputElement;
    input.focus();
    const closeMenu = new Event("close-auto-focus", { cancelable: true });
    wrapper
      .findComponent({ name: "DropdownMenuContent" })
      .vm.$emit("close-auto-focus", closeMenu);
    expect(closeMenu.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);

    wrapper
      .findComponent({ name: "CreateTeam" })
      .vm.$emit("update:open", false);
    await wrapper.vm.$nextTick();
    vi.runAllTimers();
    expect(document.activeElement).toBe(trigger);
    wrapper.unmount();
  });

  it("keeps creation open after closing the organisation dropdown", async () => {
    const wrapper = shallowMount(OrganisationSwitcher, {
      global: {
        renderStubDefaultSlot: true,
        stubs: {
          Icon: true,
          SharedOrganisationAvatar: true,
          SharedTeamSwitcher: {
            name: "TeamSwitcher",
            emits: ["create-team"],
            template: "<div />",
          },
          SettingsCreateTeam: {
            name: "CreateTeam",
            props: ["open"],
            template: "<div />",
          },
        },
      },
    });
    expect(wrapper.get("button").attributes("aria-label")).toContain(
      "Karthick Studio",
    );
    wrapper.findComponent({ name: "TeamSwitcher" }).vm.$emit("create-team");
    await wrapper.vm.$nextTick();
    const dialog = wrapper.findComponent({ name: "CreateTeam" });
    expect(dialog.props("open")).toBe(true);
    wrapper
      .findComponent({ name: "DropdownMenu" })
      .vm.$emit("update:open", false);
    await wrapper.vm.$nextTick();
    expect(dialog.props("open")).toBe(true);
    wrapper.unmount();
  });
});
