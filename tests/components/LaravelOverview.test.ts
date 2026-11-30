import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, ref, watch } from "vue";
import SiteOverview from "~/components/site/Overview.vue";
import LaravelOverview from "~/components/site/LaravelOverview.vue";
import { useSiteQueueEvents } from "~/composables/useChannelEvents";
import type { Site } from "~/types";
import { createI18nStub } from "../helpers/i18n";

vi.mock("~/composables/useChannelEvents", () => ({
  useSiteQueueEvents: vi.fn(),
  useSiteRuntimeResourceEvents: vi.fn(),
}));
const api = vi.fn();
const worker = {
  command: "php8.4 artisan queue:work database --queue=default",
  queue: "default",
  queue_connection: "database",
  running: false,
  installed_at: "2026-11-30T09:00:00Z",
  last_status_check: "2026-11-30T09:01:00Z",
  info: { state: "STOPPED" },
};
const site = (status: string) =>
  ({
    id: "site-1",
    type: "laravel",
    address: "shop.example.com",
    installed_at: "2026-11-30T08:00:00Z",
    php_version: "php84",
    repository: {
      full_name: "example/shop",
      html_url: "https://github.com/example/shop",
    },
    latest_deployment: {
      id: "deploy-1",
      site_id: "site-1",
      status,
      task_id: "task-1",
    },
  }) as Site;
const mountOverview = (status = "finished", overrides: Partial<Site> = {}) =>
  mount(SiteOverview, {
    props: {
      server: { id: "server-1" } as never,
      site: { ...site(status), ...overrides },
    },
    global: {
      stubs: {
        OverviewDetails: true,
        SiteLaravelOverview: LaravelOverview,
        SiteAutodeploy: true,
        Icon: true,
        SiteLoadBalancedBanner: true,
        SiteDeploymentLogs: true,
        FeatureConfirmationDialog: true,
        NuxtLink: {
          props: ["to"],
          template: "<a :href=\"'/?tab=' + to.query.tab\"><slot /></a>",
        },
      },
    },
  });

enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("useAuth", () => ({
    user: ref({ current_team_id: "team-1" }),
  }));
  vi.stubGlobal("useCan", () => ({ canEdit: ref(true) }));
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("$api", (endpoint: string) =>
    endpoint.endsWith("/deployments")
      ? Promise.resolve({ data: [] })
      : api(endpoint),
  );
  vi.mocked(useSiteQueueEvents).mockClear();
  api.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Laravel operations overview", () => {
  it("reports confirmed worker problems and clears the alert when the worker recovers", async () => {
    api.mockResolvedValueOnce({ data: [worker] }).mockResolvedValueOnce({
      data: [{ ...worker, running: true, info: { state: "RUNNING" } }],
    });
    const wrapper = mountOverview("finished", { tls_setting: "auto" });
    await vi.advanceTimersByTimeAsync(200);
    expect(wrapper.get("h1").text()).toBe("shop.example.com");
    expect(
      wrapper
        .get('button[aria-label="Automatic HTTPS"] icon-stub')
        .attributes("name"),
    ).toBe("lucide:lock");
    expect(
      wrapper
        .get('a[href="https://github.com/example/shop"]')
        .attributes("target"),
    ).toBe("_blank");

    expect(wrapper.text()).toContain("1 stopped");

    const [team, event] = vi.mocked(useSiteQueueEvents).mock.calls[0]!;
    expect(team).toMatchObject({ value: "team-1" });
    event({ site_id: "site-1" }, "queues.synced");
    await vi.advanceTimersByTimeAsync(200);
    expect(wrapper.text()).toContain("1 running");
    expect(wrapper.text()).not.toContain("1 stopped");
  });

  it("keeps pending or unrelated processes out of the stopped-worker alert and hides live logs when finished", async () => {
    api.mockResolvedValue({
      data: [
        { ...worker, info: { state: "STARTING" } },
        { ...worker, command: "php8.4 artisan inertia:start-ssr" },
      ],
    });
    const wrapper = mountOverview("running");
    await vi.advanceTimersByTimeAsync(200);
    expect(wrapper.text()).toContain("1 starting");
    expect(wrapper.text()).not.toContain("1 stopped");
    expect(wrapper.findComponent({ name: "SiteDeploymentLogs" }).exists()).toBe(
      true,
    );

    await wrapper.setProps({ site: site("finished") });
    await flushPromises();
    expect(wrapper.findComponent({ name: "SiteDeploymentLogs" }).exists()).toBe(
      false,
    );
    expect(wrapper.get('a[href="/?tab=deployments"]').text()).toBe(
      "View deployments",
    );
  });

  it("links to manually configured resources instead of offering duplicate enables", async () => {
    api.mockResolvedValue({ data: [worker] });
    const wrapper = mountOverview("finished", {
      features: ["horizon", "inertia", "reverb"],
      manual_feature_resources: {
        queue: "queues",
        scheduler: "scheduler",
        inertia: "daemons",
        reverb: "daemons",
      },
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(wrapper.find("#scheduler-toggle").exists()).toBe(false);
    expect(wrapper.get('a[href="/?tab=schedulers"]').text()).toBe(
      "Manage schedules",
    );

    for (const id of ["queue", "horizon", "inertia", "reverb"]) {
      expect(wrapper.find(`#${id}-toggle`).exists()).toBe(false);
    }
    expect(wrapper.findAll('a[href="/?tab=daemons"]')).toHaveLength(2);
    expect(wrapper.text()).toContain("Queue Workers already configured");
    expect(api).toHaveBeenCalledTimes(1);
  });
});
