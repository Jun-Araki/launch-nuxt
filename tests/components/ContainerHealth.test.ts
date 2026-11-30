import { mount } from "@vue/test-utils";
import { computed } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContainerHealth from "../../components/server/metrics/ContainerHealth.vue";

describe("ContainerHealth", () => {
  beforeEach(() => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useI18n", () => ({
      t: (key: string) => key,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders standalone Docker workload health", () => {
    const wrapper = mount(ContainerHealth, {
      props: {
        containers: [],
        containersLoading: false,
        containersError: false,
      },
      global: {
        stubs: {
          DockerStatusIndicator: true,
          Icon: true,
          NuxtLink: true,
        },
      },
    });

    expect(wrapper.classes()).toEqual(
      expect.arrayContaining([
        "overflow-hidden",
        "rounded-lg",
        "border",
        "border-border",
        "bg-card",
      ]),
    );
    expect(wrapper.get("h2").text()).toBe(
      "server.metrics.operational.dockerTitle",
    );
    expect(wrapper.text()).toContain("server.metrics.noWorkloads");
  });
});
