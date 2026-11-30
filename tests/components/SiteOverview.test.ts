import { flushPromises, mount } from "@vue/test-utils";
import { computed, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SiteOverview from "../../components/site/Overview.vue";
import { createI18nStub } from "../helpers/i18n";

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("useCan", () => ({ canEdit: ref(true) }));
  vi.stubGlobal("$api", vi.fn().mockResolvedValue({ data: [] }));
  vi.stubGlobal("useI18n", () => createI18nStub());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("site overview", () => {
  it.each(["laravel", "generic", "static", "wordpress", "phpmyadmin"])(
    "renders the shared overview for %s",
    (type) => {
      const wrapper = mount(SiteOverview, {
        props: {
          server: { id: "server-1" } as never,
          site: {
            id: "site-1",
            address: "shop.example.com",
            type,
            php_version: type === "static" ? undefined : "php84",
            tls_setting: "auto",
            zero_downtime_deployment: type === "laravel",
          } as never,
        },
        global: {
          stubs: {
            OverviewDetails: true,
            Icon: true,
            SiteDeploymentLogs: true,
            SiteLoadBalancedBanner: true,
            SiteAutodeploy: true,
            SiteLaravelOverview: true,
            NuxtLink: true,
          },
        },
      });

      const header = wrapper.get("header");
      expect(header.text().includes("Zero Downtime")).toBe(type === "laravel");
      expect(header.findComponent({ name: "SiteAutodeploy" }).exists()).toBe(
        !["wordpress", "phpmyadmin"].includes(type),
      );
      expect(wrapper.text()).toContain("Recent deployments");
      expect(wrapper.text().includes("PHP 8.4")).toBe(type !== "static");
      expect(
        wrapper.findComponent({ name: "SiteLaravelOverview" }).exists(),
      ).toBe(type === "laravel");
      expect(wrapper.text()).not.toContain("php84");
    },
  );

  it("shows the installation timestamp while history loads and the deployment when it arrives", async () => {
    let resolveHistory!: (response: unknown) => void;
    vi.mocked($api).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveHistory = resolve;
        }),
    );
    const installed = "2026-11-30T09:00:00Z";
    const wrapper = mount(SiteOverview, {
      props: {
        server: { id: "server" } as never,
        site: { id: "site", type: "static", installed_at: installed } as never,
      },
      global: {
        stubs: {
          SharedDateTooltip: true,
          SiteLoadBalancedBanner: true,
          SiteAutodeploy: true,
          OverviewDetails: true,
          NuxtLink: true,
          Icon: true,
        },
      },
    });
    expect(wrapper.text()).toContain("Site installed");
    expect(
      wrapper.findComponent({ name: "SharedDateTooltip" }).attributes("date"),
    ).toBe(installed);
    resolveHistory({
      data: [
        {
          id: "first",
          site_id: "site",
          status: "finished",
          created_at: installed,
          commit_data: { message: "Initial release" },
        },
      ],
    });
    await flushPromises();
    expect(wrapper.text()).toContain("Initial release");
    expect(wrapper.text()).not.toContain("Site installed");
    wrapper.unmount();
  });

  it("keeps the installation visible when a site has no recorded deployment history", async () => {
    const wrapper = mount(SiteOverview, {
      props: {
        server: { id: "server" } as never,
        site: {
          id: "site",
          type: "laravel",
          installed_at: "2026-11-30T09:00:00Z",
        } as never,
      },
      global: {
        stubs: {
          SharedDateTooltip: true,
          SiteLaravelOverview: true,
          SiteLoadBalancedBanner: true,
          SiteAutodeploy: true,
          Icon: true,
        },
      },
    });
    await flushPromises();
    expect(wrapper.text()).toContain("Site installed");
    expect(wrapper.text()).not.toContain("No deployment");
    wrapper.unmount();
  });
});
