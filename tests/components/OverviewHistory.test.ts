import { enableAutoUnmount, mount } from "@vue/test-utils";
import { computed } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import History from "~/components/overview/History.vue";
import type { Deployment } from "~/types";
import type { DockerDeployment } from "~/services/dockerService";
import { createI18nStub } from "../helpers/i18n";

enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("computed", computed);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Docker overview history", () => {
  it.each(["application", "compose", "database"] as const)(
    "reconciles active %s tasks and keeps completed history",
    async (kind) => {
      const records: DockerDeployment[] = [
        {
          id: "active",
          team_id: "team",
          server_id: "server",
          target_type: kind,
          target_id: "target",
          action: kind === "database" ? "restart" : null,
          status: "deploying",
          task_id: "active-task",
          created_at: "2026-11-30T14:32:00Z",
        },
        {
          id: "queued",
          team_id: "team",
          server_id: "server",
          target_type: kind,
          target_id: "target",
          status: "pending",
          created_at: "2026-11-30T14:33:00Z",
        },
      ];
      const wrapper = mount(History, {
        props: { serverId: "server", records, database: kind === "database" },
        global: {
          stubs: { Icon: true, NuxtLink: true, SiteDeploymentLogs: true },
        },
      });
      expect(
        wrapper
          .findComponent({ name: "SiteDeploymentLogs" })
          .attributes("task-id"),
      ).toBe("active-task");
      if (kind === "database") expect(wrapper.text()).toContain("Restart");
      await vi.advanceTimersByTimeAsync(5000);
      expect(wrapper.emitted("refresh")).toHaveLength(1);
      await wrapper.setProps({
        records: records.map((record) => ({ ...record, status: "success" })),
      });
      await vi.advanceTimersByTimeAsync(5000);
      expect(wrapper.emitted("refresh")).toHaveLength(1);
      expect(
        wrapper.findComponent({ name: "SiteDeploymentLogs" }).exists(),
      ).toBe(false);
      expect(wrapper.findAll("tbody tr")).toHaveLength(2);
    },
  );
});

describe("native overview history", () => {
  it("shows a repeat deployment as deploying and spins only while it runs", async () => {
    const records = [
      {
        id: "current",
        site_id: "site",
        status: "installing",
        created_at: "2026-11-30T14:32:00Z",
      },
      {
        id: "previous",
        site_id: "site",
        status: "finished",
        created_at: "2026-11-28T09:00:00Z",
      },
    ] as Deployment[];
    const wrapper = mount(History, {
      props: { records, serverId: "server" },
      global: {
        stubs: { Icon: true, NuxtLink: true, SiteDeploymentLogs: true },
      },
    });

    expect(wrapper.text().match(/Deploying/g)).toHaveLength(2);
    expect(wrapper.text()).not.toContain("Installing");
    const spinners = wrapper.findAll('[name="lucide:loader-circle"]');
    expect(spinners).toHaveLength(2);
    expect(
      spinners.every((icon) =>
        icon.classes().includes("motion-safe:animate-spin"),
      ),
    ).toBe(true);
    expect(wrapper.get('[name="lucide:circle-check"]').classes()).not.toContain(
      "motion-safe:animate-spin",
    );

    await wrapper.setProps({
      records: records.map((record) => ({ ...record, status: "finished" })),
    });
    expect(wrapper.find('[name="lucide:loader-circle"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Current deployment");
  });
});
