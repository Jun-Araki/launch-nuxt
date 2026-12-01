import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, onMounted, ref, watch } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ShowSchedulers from "../../components/server/ShowSchedulers.vue";
import { createI18nStub } from "../helpers/i18n";

const permissions = { canEdit: ref(false), canDelete: ref(false) };
const cron = {
  id: "cron-1",
  command: "echo hello",
  expression: "0 2 * * *",
};

beforeEach(() => {
  permissions.canEdit.value = false;
  permissions.canDelete.value = false;
  for (const [name, value] of Object.entries({
    computed,
    onMounted,
    ref,
    watch,
    $api: vi.fn().mockResolvedValue({ data: [cron] }),
    useCan: () => permissions,
    useI18n: createI18nStub,
    useLiveRefresh: (refresh: () => Promise<unknown>) => refresh,
    useServerModelEvents: vi.fn(),
  }))
    vi.stubGlobal(name, value);
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  { role: "member", edit: false, remove: false },
  { role: "editor", edit: true, remove: false },
  { role: "admin", edit: true, remove: true },
])("shows the allowed cron actions for a $role", async ({ edit, remove }) => {
  permissions.canEdit.value = edit;
  permissions.canDelete.value = remove;
  const wrapper = shallowMount(ShowSchedulers, {
    props: { server: { id: "server-1" } as never },
    global: {
      stubs: {
        Dialog: true,
        Icon: true,
        ServerCreateScheduler: { template: "<div data-create-cron />" },
        ServerLogViewer: true,
        SharedConfirmationDialog: true,
        SharedCronSchedule: true,
        SharedInstallationStatus: true,
        SharedDataTable: {
          props: ["data", "actions"],
          template:
            '<div><button v-for="action in actions.filter(action => !action.show || action.show(data[0]))" :key="action.label">{{ action.label }}</button></div>',
        },
      },
    },
  });
  await flushPromises();
  const buttons = wrapper.findAll("button").map((button) => button.text());
  expect(buttons).toContain("View Logs");
  expect(buttons.includes("Edit")).toBe(edit);
  expect(buttons.includes("Delete")).toBe(remove);
  expect(wrapper.find("[data-create-cron]").exists()).toBe(edit);
  wrapper.unmount();
});
