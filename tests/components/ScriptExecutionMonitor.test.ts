import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, onUnmounted, ref, watch } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ExecutionMonitor from "../../components/scripts/ExecutionMonitor.vue";

const observer = vi.hoisted(() => ({
  connectExecution: vi.fn(),
  disconnectAll: vi.fn(),
}));
vi.mock("~/composables/useScriptExecution", () => ({
  useScriptExecution: () => observer,
}));
const api = vi.fn();
const execution = {
  id: 7,
  server_id: "server",
  server_name: "Production",
  script_id: "script",
  batch_id: "batch",
  status: "running",
  output: "first\n",
  exit_code: null,
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  for (const [name, value] of Object.entries({
    computed,
    onUnmounted,
    ref,
    watch,
    $api: api,
    useI18n: () => ({ t: (key: string) => key }),
  }))
    vi.stubGlobal(name, value);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("merges replayed socket output without duplication and polls through completion", async () => {
  api
    .mockResolvedValueOnce({ data: [{ ...execution }] })
    .mockResolvedValueOnce({
      data: [
        {
          ...execution,
          status: "finished",
          output: "first\nsecond\n",
          exit_code: 0,
        },
      ],
    });
  const wrapper = shallowMount(ExecutionMonitor, {
    props: {
      open: true,
      scriptId: "script",
      scriptName: "Script",
      batchId: "batch",
      serverIds: ["server"],
    },
    global: { renderStubDefaultSlot: true, stubs: { Icon: true } },
  });
  await flushPromises();
  const output = observer.connectExecution.mock.calls[0][3];
  const status = observer.connectExecution.mock.calls[0][4];
  output("first\n");
  output("first\nsecond\n");
  status("finished", 0);
  await vi.advanceTimersByTimeAsync(2000);
  expect(wrapper.text().match(/first/g)).toHaveLength(1);
  expect(wrapper.text()).toContain("second");
  expect(api).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(6000);
  expect(api).toHaveBeenCalledTimes(2);
  wrapper.unmount();
});

it("does not poll indefinitely after an execution finishes without output", async () => {
  api.mockResolvedValue({
    data: [
      { ...execution, status: "finished", output: undefined, exit_code: 0 },
    ],
  });
  const wrapper = shallowMount(ExecutionMonitor, {
    props: {
      open: true,
      scriptId: "script",
      scriptName: "Script",
      batchId: "batch",
      serverIds: ["server"],
    },
    global: { stubs: { Icon: true } },
  });
  await flushPromises();
  await vi.advanceTimersByTimeAsync(6000);
  expect(api).toHaveBeenCalledTimes(1);
  expect(observer.connectExecution).not.toHaveBeenCalled();
  wrapper.unmount();
});
