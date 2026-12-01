import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ScriptLibrary from "../../pages/scripts/index.vue";

const api = vi.fn();
const permissions = { canEdit: ref(true), canDelete: ref(true) };
const script = {
  id: "script",
  name: "Install tools",
  content: "echo done",
  run_as: "root",
  user_id: "owner",
  team_id: "team",
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
};
const runDialog = {
  props: ["open", "script"],
  emits: ["update:open", "ran"],
  template: "<div data-run-monitor>Execution monitor</div>",
};
beforeEach(() => {
  permissions.canEdit.value = true;
  permissions.canDelete.value = true;
  api.mockResolvedValue({ data: [script] });
  for (const [name, value] of Object.entries({
    computed,
    onMounted,
    ref,
    watch,
    definePageMeta: vi.fn(),
    useHead: vi.fn(),
    $api: api,
    useAuth: () => ({ user: ref({ id: "owner", current_team_id: "team" }) }),
    useState: (_key: string, init: () => unknown) => ref(init()),
    useI18n: () => ({ t: (key: string) => key }),
    useCan: () => permissions,
  }))
    vi.stubGlobal(name, value);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("keeps the execution monitor mounted after the run picker closes", async () => {
  const wrapper = shallowMount(ScriptLibrary, {
    global: {
      stubs: {
        Icon: true,
        Input: true,
        Badge: true,
        SharedDateTooltip: true,
        SharedConfirmationDialog: true,
        ScriptsCreateScript: true,
        ScriptsExecutionHistory: true,
        ScriptsRunScript: runDialog,
        Button: { template: "<button><slot /></button>" },
      },
    },
  });
  await flushPromises();
  const runButton = wrapper
    .findAll("button")
    .find((button) => button.text() === "operations.scripts.list.runTitle");
  expect(runButton).toBeDefined();
  await runButton!.trigger("click");
  const dialog = wrapper.findComponent(runDialog);
  expect(dialog.props("open")).toBe(true);
  dialog.vm.$emit("update:open", false);
  dialog.vm.$emit("ran");
  await nextTick();
  expect(wrapper.findComponent(runDialog).exists()).toBe(true);
  expect(wrapper.get("[data-run-monitor]").text()).toBe("Execution monitor");
  wrapper.unmount();
});

it("keeps read-only library members on viewing and history actions", async () => {
  permissions.canEdit.value = false;
  permissions.canDelete.value = false;
  const wrapper = shallowMount(ScriptLibrary, {
    global: {
      stubs: {
        Icon: true,
        Input: true,
        Badge: true,
        SharedDateTooltip: true,
        SharedConfirmationDialog: true,
        ScriptsCreateScript: true,
        ScriptsExecutionHistory: true,
        ScriptsRunScript: runDialog,
        Button: { template: "<button><slot /></button>" },
      },
    },
  });
  await flushPromises();
  expect(wrapper.text()).toContain("operations.scripts.list.historyTitle");
  expect(wrapper.text()).not.toContain("operations.scripts.list.runTitle");
  expect(wrapper.text()).not.toContain("operations.scripts.list.editTitle");
  expect(
    wrapper.find('[aria-label="operations.scripts.list.deleteTitle"]').exists(),
  ).toBe(false);
  expect(wrapper.findComponent({ name: "ScriptsCreateScript" }).exists()).toBe(
    false,
  );
  wrapper.unmount();
});
