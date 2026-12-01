import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, nextTick, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RestoreBackupDialog from "../../components/database/RestoreBackupDialog.vue";
import type {
  DockerDatabase,
  DockerDatabaseBackupRun,
} from "../../services/dockerService";
import { createI18nStub } from "../helpers/i18n";

const mocks = vi.hoisted(() => ({
  listForServer: vi.fn(),
  restoreBackup: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("~/services/dockerService", () => ({
  dockerService: { databases: mocks },
}));
vi.mock("vue-sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));

const database = (overrides: Partial<DockerDatabase> = {}): DockerDatabase => ({
  id: "source-id",
  team_id: "team-id",
  server_id: "server-id",
  project_id: "project-id",
  name: "Production container",
  database_name: "production",
  engine: "mongo",
  engine_version: "7",
  status: "running",
  ...overrides,
});
const run = (
  source: string | null | undefined = "analytics",
): DockerDatabaseBackupRun => ({
  id: "snapshot-id",
  backup_id: "backup-id",
  status: "success",
  source_database: source,
  object_key: "snapshots/archive.bson.gz",
  created_at: "2026-11-14T00:00:00Z",
});

const mountDialog = (source = database(), snapshot = run()) =>
  shallowMount(RestoreBackupDialog, {
    props: { open: true, sourceDatabase: source, run: snapshot },
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        Icon: true,
        Button: { template: "<button><slot /></button>" },
        Select: {
          name: "SelectStub",
          props: ["modelValue"],
          emits: ["update:modelValue"],
          template: "<div><slot /></div>",
        },
        SelectTrigger: true,
        SelectValue: true,
        SelectContent: true,
        SelectItem: true,
        NuxtLink: { props: ["to"], template: '<a :href="to"><slot /></a>' },
      },
    },
  });
type Page = ReturnType<typeof mountDialog>;
const pages: Page[] = [];
const mount = (source = database(), snapshot = run()) => {
  const page = mountDialog(source, snapshot);
  pages.push(page);
  return page;
};
const state = (page: Page) =>
  (
    page.vm.$ as unknown as {
      setupState: {
        selectedTargetId: string;
        handleRestore: () => Promise<void>;
      };
    }
  ).setupState;
const restoreButton = (page: Page) => page.findAll("button").at(-1)!;
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listForServer.mockResolvedValue({ data: [database()] });
  mocks.restoreBackup.mockResolvedValue(undefined);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("useLocalePreference", () => ({ effectiveLocale: ref("en") }));
});
afterEach(() => {
  pages.splice(0).forEach((page) => page.unmount());
  vi.unstubAllGlobals();
});

describe("database restore confirmation", () => {
  it("shows recorded and destination database names when restoring inside the same container", async () => {
    const page = mount();
    await flushPromises();
    expect(page.get('[data-testid="restore-source-namespace"]').text()).toBe(
      "analytics",
    );
    expect(page.get('[data-testid="restore-target-namespace"]').text()).toBe(
      "production",
    );
    expect(page.text()).toContain(
      "The snapshot database analytics will be restored into production.",
    );
    expect(page.text()).toContain(
      "different database names inside the same container",
    );
    expect(restoreButton(page).attributes("disabled")).toBeUndefined();
    await restoreButton(page).trigger("click");
    await flushPromises();
    expect(mocks.restoreBackup).toHaveBeenCalledWith(
      "server-id",
      "project-id",
      "source-id",
      "snapshot-id",
      undefined,
    );
  });

  it("updates the destination namespace and request when another resource is selected", async () => {
    const target = database({
      id: "target-id",
      name: "Staging container",
      database_name: "staging_data",
    });
    mocks.listForServer.mockResolvedValue({ data: [database(), target] });
    const page = mount();
    await flushPromises();
    page
      .getComponent({ name: "SelectStub" })
      .vm.$emit("update:modelValue", target.id);
    await nextTick();
    expect(page.get('[data-testid="restore-target-namespace"]').text()).toBe(
      "staging_data",
    );
    expect(page.text()).toContain(
      "analytics will be restored into staging_data",
    );
    expect(page.text()).not.toContain(
      "different database names inside the same container",
    );
    await restoreButton(page).trigger("click");
    expect(mocks.restoreBackup).toHaveBeenCalledWith(
      "server-id",
      "project-id",
      "source-id",
      "snapshot-id",
      "target-id",
    );
  });

  it.each([null, undefined, ""])(
    "blocks MongoDB snapshots with source %j and links to manual recovery",
    async (source) => {
      const page = mount(database(), { ...run(), source_database: source });
      await flushPromises();
      expect(page.text()).toContain("It cannot be restored here.");
      expect(
        page
          .get('a[href="/docs/application/backups#manual-mongodb-recovery"]')
          .text(),
      ).toBe("Manual MongoDB recovery guide");
      expect(restoreButton(page).attributes("disabled")).toBeDefined();
      await state(page).handleRestore();
      expect(mocks.restoreBackup).not.toHaveBeenCalled();
    },
  );

  it.each([null, undefined, ""])(
    "does not infer the destination from display name or credentials when database_name is %j",
    async (databaseName) => {
      const source = database({
        database_name: databaseName,
        credentials: {
          username: "user",
          password: "do-not-display",
          database: "hidden-name",
        },
      });
      mocks.listForServer.mockResolvedValue({ data: [source] });
      const page = mount(source);
      await flushPromises();
      expect(page.get('[data-testid="restore-target-namespace"]').text()).toBe(
        "Unavailable",
      );
      expect(page.text()).not.toContain("hidden-name");
      expect(page.text()).not.toContain("do-not-display");
      expect(page.text()).toContain(
        "The destination database name is unavailable.",
      );
      expect(restoreButton(page).attributes("disabled")).toBeDefined();
      await state(page).handleRestore();
      expect(mocks.restoreBackup).not.toHaveBeenCalled();
    },
  );

  it("allows a legacy SQL snapshot when the destination database is known", async () => {
    const source = database({ engine: "postgres" });
    mocks.listForServer.mockResolvedValue({ data: [source] });
    const page = mount(source, { ...run(), source_database: null });
    await flushPromises();
    expect(page.get('[data-testid="restore-source-namespace"]').text()).toBe(
      "Not recorded",
    );
    expect(restoreButton(page).attributes("disabled")).toBeUndefined();
    expect(page.find('a[href*="manual-mongodb-recovery"]').exists()).toBe(
      false,
    );
  });

  it("describes Redis as a whole-instance restore without requiring a database name", async () => {
    const source = database({ engine: "redis", database_name: null });
    mocks.listForServer.mockResolvedValue({ data: [source] });
    const page = mount(source, { ...run(), source_database: null });
    await flushPromises();
    expect(page.get('[data-testid="restore-source-namespace"]').text()).toBe(
      "Entire instance",
    );
    expect(page.get('[data-testid="restore-target-namespace"]').text()).toBe(
      "Entire instance",
    );
    expect(restoreButton(page).attributes("disabled")).toBeUndefined();
  });

  it("refreshes destination names on reopening and does not accept stale responses from another resource", async () => {
    const first = deferred<{ data: DockerDatabase[] }>();
    mocks.listForServer.mockReturnValueOnce(first.promise);
    const page = mount();
    expect(restoreButton(page).attributes("disabled")).toBeDefined();
    const next = database({
      id: "next-id",
      server_id: "next-server",
      database_name: "next_data",
    });
    mocks.listForServer.mockResolvedValueOnce({ data: [next] });
    await page.setProps({ sourceDatabase: next });
    await flushPromises();
    first.resolve({ data: [database()] });
    await flushPromises();
    expect(page.get('[data-testid="restore-target-namespace"]').text()).toBe(
      "next_data",
    );
    expect(state(page).selectedTargetId).toBe("next-id");
    await page.setProps({ open: false });
    mocks.listForServer.mockResolvedValueOnce({
      data: [{ ...next, database_name: "updated_data" }],
    });
    await page.setProps({ open: true });
    await flushPromises();
    expect(page.get('[data-testid="restore-target-namespace"]').text()).toBe(
      "updated_data",
    );
  });

  it("keeps the dialog open when restore fails and shows Japanese mapping warnings", async () => {
    vi.stubGlobal("useI18n", () => createI18nStub("ja"));
    mocks.restoreBackup.mockRejectedValue({
      data: { message: "Restore did not complete" },
    });
    const page = mount();
    await flushPromises();
    expect(page.text()).toContain("analytics を production に復元します");
    expect(page.text()).toContain("同じコンテナ内");
    await restoreButton(page).trigger("click");
    await flushPromises();
    expect(mocks.error).toHaveBeenCalledWith("Restore did not complete");
    expect(page.emitted("update:open")).toBeUndefined();
  });
});
