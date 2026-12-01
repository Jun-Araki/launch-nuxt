import {
  enableAutoUnmount,
  flushPromises,
  shallowMount,
} from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { toast } from "vue-sonner";
import LaravelFeatures from "~/components/site/LaravelFeatures.vue";
import Queues from "~/components/site/Queues.vue";
import { useSiteQueueEvents } from "~/composables/useChannelEvents";
import type { Site } from "~/types";
import { createI18nStub } from "../helpers/i18n";

vi.mock("vue-sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("~/composables/useChannelEvents", () => ({
  useSiteQueueEvents: vi.fn(),
}));

const api = vi.fn();
const site = (overrides: Partial<Site> = {}) =>
  ({
    id: "site-1",
    installed_at: "2026-11-30T11:00:00Z",
    type: "laravel",
    pending_features: [],
    enabled_features: [],
    ...overrides,
  }) as Site;
const passthrough = { template: "<div><slot /></div>" };

const mountFeatures = () =>
  shallowMount(LaravelFeatures, {
    props: { serverId: "server-1", site: site() },
    global: {
      stubs: {
        Icon: true,
        Label: passthrough,
        FeatureConfirmationDialog: true,
        OperationRow: false,
        Button: false,
        Primitive: false,
        NuxtLink: true,
        Switch: {
          props: ["modelValue", "disabled"],
          emits: ["update:modelValue"],
          template:
            '<button role="switch" :aria-checked="modelValue" :disabled="disabled" @click="$emit(\'update:modelValue\', !modelValue)" />',
        },
      },
    },
  });

enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.mocked(useSiteQueueEvents).mockClear();
  api.mockReset();
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("useCan", () => ({ canEdit: ref(true) }));
  vi.stubGlobal("useAuth", () => ({
    user: ref({ current_team_id: "team-1" }),
  }));
  vi.stubGlobal("$api", api);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Laravel feature progress", () => {
  it("shows scheduler progress immediately and waits for confirmed completion", async () => {
    api.mockResolvedValue({});
    const wrapper = mountFeatures();
    const scheduler = wrapper.get("#scheduler-toggle");
    await scheduler.trigger("click");
    await flushPromises();

    expect(scheduler.attributes("disabled")).toBeDefined();
    expect(wrapper.text()).toContain("Enabling…");
    expect(toast.success).not.toHaveBeenCalled();
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith(
      "/servers/server-1/sites/site-1/features/scheduler/enable",
      { method: "POST", body: {} },
    );

    await wrapper.setProps({ site: site({ pending_features: ["scheduler"] }) });
    await vi.advanceTimersByTimeAsync(3000);
    expect(wrapper.emitted("updated")).toHaveLength(2);
    await wrapper.setProps({
      site: site({ enabled_features: ["scheduler"] }),
    });
    expect(scheduler.attributes("aria-checked")).toBe("true");
    expect(scheduler.attributes("disabled")).toBeUndefined();
    expect(toast.success).toHaveBeenCalledWith("Feature enabled successfully");
    await vi.advanceTimersByTimeAsync(3000);
    expect(wrapper.emitted("updated")).toHaveLength(2);
  });

  it("makes the queue toggle available again when enabling fails on the server", async () => {
    api.mockResolvedValue({});
    const wrapper = mountFeatures();
    const queue = wrapper.get("#queue-toggle");
    await queue.trigger("click");
    await flushPromises();
    await wrapper.setProps({ site: site({ pending_features: ["queue"] }) });
    await wrapper.setProps({ site: site() });

    expect(queue.attributes("aria-checked")).toBe("false");
    expect(queue.attributes("disabled")).toBeUndefined();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Failed to enable feature");
  });

  it("refreshes a new queue automatically and displays Running only after Supervisor confirms it", async () => {
    const pending = {
      id: "queue-1",
      queue: "default",
      running: false,
      installed_at: null,
    };
    const installing = {
      ...pending,
      installed_at: "2026-11-30T12:00:00Z",
      last_status_check: "2026-11-30T12:00:00Z",
      info: { state: "STARTING" },
    };
    api
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [pending] })
      .mockResolvedValueOnce({ data: [installing] })
      .mockResolvedValueOnce({
        data: [{ ...installing, running: true, info: { state: "RUNNING" } }],
      });
    const wrapper = shallowMount(Queues, {
      props: { serverId: "server-1", siteId: "site-1", site: site() },
      global: {
        stubs: {
          Icon: true,
          Alert: passthrough,
          Badge: passthrough,
          Tooltip: passthrough,
          TooltipProvider: passthrough,
          TooltipTrigger: passthrough,
          TooltipContent: passthrough,
          SharedConfirmationDialog: true,
          SharedLogViewerDialog: true,
          SharedDateTooltip: true,
          SiteAutoRestartQueue: true,
          SiteCreateQueue: {
            emits: ["created"],
            template:
              "<button @click=\"$emit('created')\">Create queue worker</button>",
          },
          SharedDataTable: {
            props: ["data"],
            template:
              '<div><slot v-if="data.length === 0" name="empty" /><div v-for="row in data" :key="row.id"><slot name="cell-running" :row="row" /></div></div>',
          },
        },
      },
    });
    await flushPromises();
    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Installing");
    expect(wrapper.text()).not.toContain("Stopped");

    const onEvent = vi.mocked(useSiteQueueEvents).mock.calls[0][1];
    onEvent({ site_id: "site-1", queue_id: "queue-1" }, "queue.installed");
    await vi.advanceTimersByTimeAsync(200);
    expect(wrapper.text()).toContain("Starting");
    await vi.advanceTimersByTimeAsync(3000);
    expect(wrapper.text()).toContain("Running");
    expect(wrapper.text()).not.toContain("Starting");
    await vi.advanceTimersByTimeAsync(3000);
    expect(api).toHaveBeenCalledTimes(4);
  });
});
