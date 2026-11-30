import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResourceHistory from "~/components/server/metrics/ResourceHistory.vue";
import type { MetricsData } from "~/composables/useMetricsStream";
import { createI18nStub } from "../helpers/i18n";

beforeEach(() => vi.stubGlobal("useI18n", createI18nStub));
afterEach(() => vi.unstubAllGlobals());
const sample = (second: number): MetricsData => ({
  timestamp: new Date(second * 1000).toISOString(),
  cpu: 25,
  load: [1.5, 1.2, 1.1],
  memory: { used: 512, total: 1024, free: 512, percent: 50 },
  disk: { used: 256, total: 1024, free: 768, percent: 25 },
  processes: [],
  network: { rx_bytes: 0, tx_bytes: 0, rx_rate: 0, tx_rate: 0 },
});
describe("resource history", () => {
  it("switches between measured percentages and load, retaining gaps in the last minute", async () => {
    const wrapper = mount(ResourceHistory, {
      props: { history: [0, 61, 62, 90].map(sample) },
      global: { stubs: { Icon: true } },
    });
    const path = wrapper.get("path").attributes("d");
    expect(path?.match(/M/g)).toHaveLength(2);
    expect(path?.match(/L/g)).toHaveLength(1);
    await wrapper.get("button:last-child").trigger("click");
    expect(wrapper.get("h3").text()).toBe("Load");
    expect(wrapper.get("svg").attributes("aria-label")).toContain("1.50");
    expect(wrapper.get("button:last-child").attributes("aria-pressed")).toBe(
      "true",
    );
    await wrapper.setProps({ history: [] });
    expect(wrapper.get("svg").attributes("aria-label")).toContain("—");
  });
});
