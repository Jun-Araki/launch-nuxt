import { mount } from "@vue/test-utils";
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

      expect(wrapper.text()).toContain("Recent deployments");
      expect(wrapper.text().includes("PHP 8.4")).toBe(type !== "static");
      expect(
        wrapper.findComponent({ name: "SiteLaravelOverview" }).exists(),
      ).toBe(type === "laravel");
      expect(wrapper.text()).not.toContain("php84");
    },
  );
});
