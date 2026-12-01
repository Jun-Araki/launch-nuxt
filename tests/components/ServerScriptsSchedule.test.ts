import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, defineComponent, onMounted, ref, watch } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ServerScripts from "../../components/server/Scripts.vue";
import CreateScheduler from "../../components/server/CreateScheduler.vue";
import type { Server } from "../../types";
import { createI18nStub } from "../helpers/i18n";

const api = vi.fn();
vi.mock("vue-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
const scripts = [
  {
    id: "script-1",
    name: "Refresh cache",
    run_as: "root",
    content: "echo refreshed",
    user_id: "owner",
    team_id: "team-1",
  },
  {
    id: "script-2",
    name: "Clear logs",
    run_as: "local",
    content: "echo cleaned",
    user_id: "owner",
    team_id: "team-1",
  },
];

beforeEach(() => {
  api
    .mockReset()
    .mockImplementation((path: string) =>
      Promise.resolve({ data: path === "/scripts" ? scripts : {} }),
    );
  for (const [name, value] of Object.entries({
    computed,
    onMounted,
    ref,
    watch,
    $api: api,
    useAuth: () => ({ user: ref({ id: "owner", current_team_id: "team-1" }) }),
    useCan: () => ({ canEdit: ref(true) }),
    useI18n: createI18nStub,
    useLocalePath: () => (path: string) => path,
  }))
    vi.stubGlobal(name, value);
});
afterEach(() => vi.unstubAllGlobals());

it("opens the scheduler from a server script and saves only that script on the current server", async () => {
  const wrapper = shallowMount(ServerScripts, {
    props: {
      server: {
        id: "server-1",
        name: "Production",
        connected: true,
        status: "running",
        provisioned_at: "2026-11-30T12:00:00Z",
        users: { root: "root", local: "captain" },
      } as Server,
    },
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        ServerCreateScheduler: CreateScheduler,
        ScriptsCreateScript: true,
        ScriptsExecutionHistory: true,
        ScriptsRunScript: true,
        Icon: true,
        Input: true,
        NuxtLink: true,
        Button: { template: "<button><slot /></button>" },
        Dialog: { template: "<div><slot /></div>" },
        DialogContent: { template: "<div><slot /></div>" },
        DialogHeader: { template: "<div><slot /></div>" },
        DialogTitle: { template: "<div><slot /></div>" },
        DialogDescription: { template: "<div><slot /></div>" },
        DialogFooter: { template: "<div><slot /></div>" },
        Select: true,
        RadioGroup: true,
        Label: true,
        SharedCodeEditor: {
          props: ["modelValue"],
          template: "<pre>{{ modelValue }}</pre>",
        },
        SharedConfirmationDialog: defineComponent({
          setup(_, { expose }) {
            expose({ show: () => Promise.resolve({ ok: true }) });
            return () => null;
          },
        }),
      },
    },
  });
  await flushPromises();
  const scheduleButtons = wrapper
    .findAll("button")
    .filter((button) => button.text() === "Schedule");
  expect(scheduleButtons).toHaveLength(2);
  await scheduleButtons[1].trigger("click");
  await flushPromises();
  const scheduler = wrapper.findComponent(CreateScheduler);
  expect(scheduler.props()).toMatchObject({
    open: true,
    scriptId: "script-2",
    hideTrigger: true,
  });
  expect(wrapper.get("pre").text()).toBe("echo cleaned");
  await wrapper.get("form").trigger("submit");
  await flushPromises();
  expect(api).toHaveBeenCalledWith("/servers/server-1/crons", {
    method: "POST",
    body: { script_id: "script-2", expression: "* * * * *", user: "captain" },
  });
  expect(scheduler.props("open")).toBe(false);
  wrapper.unmount();
});
