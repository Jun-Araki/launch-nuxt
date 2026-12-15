import {
  enableAutoUnmount,
  flushPromises,
  shallowMount,
} from "@vue/test-utils";
import { computed, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RestoreBackupDialog from "../../components/database/RestoreBackupDialog.vue";
import type { DockerDatabase } from "../../services/dockerService";
import { createI18nStub } from "../helpers/i18n";

const mocks = vi.hoisted(() => ({
  listForServer: vi.fn(),
  restoreBackup: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));
vi.mock("~/services/dockerService", () => ({
  dockerService: { databases: mocks },
}));
vi.mock("vue-sonner", () => ({ toast: mocks }));

const postgres = (version: string): DockerDatabase => ({
  id: "pg" + version,
  name: "Postgres " + version,
  project_id: "project",
  team_id: "team",
  server_id: "server",
  engine: "postgres",
  engine_version: version,
  status: "running",
});
const pg16 = postgres("16");
const pg18 = postgres("18");

const mountDialog = async () => {
  const page = shallowMount(RestoreBackupDialog, {
    props: {
      open: false,
      sourceDatabase: pg16,
      run: { id: "run", backup_id: "backup", status: "success" },
    },
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        Icon: true,
        Button: { template: "<button><slot /></button>" },
        Select: {
          name: "TargetPicker",
          props: ["modelValue"],
          emits: ["update:modelValue"],
          template: "<div><slot /></div>",
        },
        SelectTrigger: true,
        SelectValue: true,
        SelectContent: true,
        SelectItem: { template: "<div data-option><slot /></div>" },
      },
    },
  });
  await page.setProps({ open: true });
  await flushPromises();
  return {
    page,
    options: () =>
      page.findAll("[data-option]").map((item) => item.attributes("value")),
    picker: () => page.getComponent({ name: "TargetPicker" }),
    restore: () => page.get("button[variant=destructive]"),
  };
};

enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.listForServer.mockResolvedValue({ data: [pg16, pg18] });
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("useLocalePreference", () => ({ effectiveLocale: ref("en") }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("restore target picker", () => {
  it("refreshes the options and default when reopened for a newer source", async () => {
    const { page, options, picker } = await mountDialog();
    expect(options()).toEqual(["pg16", "pg18"]);
    await page.setProps({ open: false });
    await page.setProps({ sourceDatabase: pg18, open: true });
    await flushPromises();
    expect(options()).toEqual(["pg18"]);
    expect(picker().props("modelValue")).toBe("pg18");
  });

  it("retries a failed lookup on reopen and sends the chosen target", async () => {
    mocks.listForServer.mockRejectedValueOnce(new Error("Network down"));
    const { page, options, picker, restore } = await mountDialog();
    expect(options()).toEqual(["pg16"]);
    await page.setProps({ open: false });
    await page.setProps({ open: true });
    await flushPromises();
    expect(options()).toEqual(["pg16", "pg18"]);
    picker().vm.$emit("update:modelValue", "pg18");
    await restore().trigger("click");
    expect(mocks.restoreBackup).toHaveBeenCalledWith(
      "server",
      "project",
      "pg16",
      "run",
      "pg18",
    );
  });

  it("waits for the current source and discards a late response", async () => {
    let finish!: (result: { data: DockerDatabase[] }) => void;
    mocks.listForServer.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { page, options, restore } = await mountDialog();
    expect(restore().attributes("disabled")).toBeDefined();
    await page.setProps({ sourceDatabase: pg18 });
    await flushPromises();
    expect(restore().attributes("disabled")).toBeUndefined();
    finish({ data: [pg16] });
    await flushPromises();
    expect(options()).toEqual(["pg18"]);
  });

  it("blocks a destination missing from this team and server", async () => {
    mocks.listForServer.mockResolvedValueOnce({
      data: [
        { ...pg16, team_id: "other" },
        { ...pg18, server_id: "elsewhere" },
      ],
    });
    const { restore } = await mountDialog();
    expect(restore().attributes("disabled")).toBeDefined();
    await restore().trigger("click");
    expect(mocks.restoreBackup).not.toHaveBeenCalled();
  });
});
