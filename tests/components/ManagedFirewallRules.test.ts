import { flushPromises, mount } from "@vue/test-utils";
import { computed, defineComponent, onMounted, ref } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import ShowNetworks from "~/components/server/ShowNetworks.vue";
import { createI18nStub } from "../helpers/i18n";

afterEach(() => vi.unstubAllGlobals());

it("shows management and customer SSH sources and allows editing only customer rules", async () => {
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("onMounted", onMounted);
  vi.stubGlobal("useI18n", createI18nStub);
  const management = {
    id: "rule-1",
    name: "SSH · Launchctl management",
    port: "2222",
    is_managed: true,
  };
  const customer = { id: "rule-2", name: "Office VPN", port: "2222" };
  vi.stubGlobal(
    "$api",
    vi.fn().mockResolvedValue({ data: [management, customer] }),
  );
  const table = defineComponent({
    props: ["data", "actions"],
    template: "<div />",
  });
  const editor = defineComponent({
    props: ["managedSshPort"],
    template: "<div />",
  });
  const wrapper = mount(ShowNetworks, {
    props: { serverId: "server" },
    global: {
      stubs: {
        SharedConfirmationDialog: true,
        SharedDataTable: table,
        ServerCreateNetwork: editor,
        Icon: true,
      },
    },
  });
  await flushPromises();
  expect(wrapper.findComponent(table).props("data")).toEqual([
    management,
    customer,
  ]);
  const actions = wrapper.findComponent(table).props("actions");
  expect(actions).toHaveLength(2);
  for (const action of actions) {
    expect(action.show(management)).toBe(false);
    expect(action.show(customer)).toBe(true);
  }
  expect(wrapper.findComponent(editor).props("managedSshPort")).toBe("2222");
  wrapper.unmount();
});
