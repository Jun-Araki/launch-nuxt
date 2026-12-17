import { flushPromises, mount } from "@vue/test-utils";
import { computed, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RestoreBackupDialog from "../../components/database/RestoreBackupDialog.vue";

const mocks = vi.hoisted(() => ({
  listForServer: vi.fn(),
  restoreBackup: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("~/services/dockerService", () => ({
  dockerService: {
    databases: {
      listForServer: mocks.listForServer,
      restoreBackup: mocks.restoreBackup,
    },
  },
}));

vi.mock("vue-sonner", () => ({
  toast: { success: mocks.success, error: mocks.error },
}));

const redis = (id: string, appendOnly?: boolean) =>
  ({
    id,
    name: id,
    engine: "redis",
    project_id: "project-1",
    server_id: "server-1",
    build_config:
      appendOnly === undefined ? {} : { redis_appendonly: appendOnly },
  }) as never;

const run = { id: "run-1", object_key: "backups/run-1.rdb.gz" } as never;

const passThrough = { template: "<div><slot /></div>" };

const mountDialog = (source = redis("cache")) =>
  mount(RestoreBackupDialog, {
    props: { sourceDatabase: source, run, open: false },
    global: {
      stubs: {
        Icon: true,
        Label: passThrough,
        Dialog: passThrough,
        DialogContent: passThrough,
        DialogDescription: passThrough,
        DialogFooter: passThrough,
        DialogHeader: passThrough,
        DialogTitle: passThrough,
        Select: {
          name: "SelectStub",
          props: ["modelValue"],
          emits: ["update:modelValue"],
          template: '<div class="select"><slot /></div>',
        },
        SelectContent: passThrough,
        SelectTrigger: true,
        SelectValue: true,
        SelectItem: {
          props: ["value", "disabled"],
          template:
            '<div class="item" :data-value="value" :data-disabled="String(!!disabled)"><slot /></div>',
        },
        Button: { template: "<button><slot /></button>" },
      },
    },
  });

type Wrapper = ReturnType<typeof mountDialog>;

const openDialog = async (wrapper: Wrapper) => {
  await wrapper.setProps({ open: true });
  await flushPromises();
};

const item = (wrapper: Wrapper, id: string) =>
  wrapper.find(`.item[data-value="${id}"]`);

const restoreButton = (wrapper: Wrapper) => wrapper.findAll("button").at(-1)!;

const pick = async (wrapper: Wrapper, id: string) => {
  wrapper
    .findComponent({ name: "SelectStub" })
    .vm.$emit("update:modelValue", id);
  await flushPromises();
};

describe("restore backup dialog and Redis AOF", () => {
  beforeEach(() => {
    mocks.listForServer.mockReset();
    mocks.restoreBackup.mockReset().mockResolvedValue(undefined);
    mocks.success.mockReset();
    mocks.error.mockReset();
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("watch", watch);
    vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
    vi.stubGlobal("useLocalePreference", () => ({
      effectiveLocale: ref("en"),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("disables another target that has AOF on and leaves the restore open", async () => {
    mocks.listForServer.mockResolvedValue({
      data: [redis("cache"), redis("queue", true), redis("sessions", false)],
    });
    const wrapper = mountDialog();
    await openDialog(wrapper);

    expect(item(wrapper, "queue").attributes("data-disabled")).toBe("true");
    expect(item(wrapper, "queue").text()).toContain(
      "workload.database.restore.aofOn",
    );
    expect(item(wrapper, "sessions").attributes("data-disabled")).toBe("false");
    expect(item(wrapper, "sessions").text()).not.toContain(
      "workload.database.restore.aofOn",
    );
    expect(wrapper.text()).not.toContain("workload.database.restore.aofBlocked");
    expect(restoreButton(wrapper).attributes("disabled")).toBeUndefined();
  });

  it("keeps a source with AOF on listed, explains why, and blocks the button", async () => {
    mocks.listForServer.mockResolvedValue({
      data: [redis("cache", true), redis("queue")],
    });
    const wrapper = mountDialog(redis("cache", true));
    await openDialog(wrapper);

    expect(item(wrapper, "cache").attributes("data-disabled")).toBe("false");
    expect(wrapper.text()).toContain("workload.database.restore.aofBlocked");
    expect(restoreButton(wrapper).attributes("disabled")).toBeDefined();

    await restoreButton(wrapper).trigger("click");
    expect(mocks.restoreBackup).not.toHaveBeenCalled();
  });

  it("opens the restore again when a target without AOF is picked", async () => {
    mocks.listForServer.mockResolvedValue({
      data: [redis("cache", true), redis("queue")],
    });
    const wrapper = mountDialog(redis("cache", true));
    await openDialog(wrapper);

    await pick(wrapper, "queue");

    expect(wrapper.text()).not.toContain("workload.database.restore.aofBlocked");
    expect(restoreButton(wrapper).attributes("disabled")).toBeUndefined();
    await restoreButton(wrapper).trigger("click");
    expect(mocks.restoreBackup).toHaveBeenCalledWith(
      "server-1",
      "project-1",
      "cache",
      "run-1",
      "queue",
    );
  });

  it("judges the source from the list, not from the prop it was opened with", async () => {
    // The page still holds the database as it was loaded; AOF was turned
    // on since.
    mocks.listForServer.mockResolvedValue({ data: [redis("cache", true)] });
    const wrapper = mountDialog(redis("cache"));
    await openDialog(wrapper);

    expect(wrapper.text()).toContain("workload.database.restore.aofBlocked");
    expect(restoreButton(wrapper).attributes("disabled")).toBeDefined();
  });

  it("fetches the targets again on every open", async () => {
    mocks.listForServer
      .mockResolvedValueOnce({ data: [redis("cache"), redis("queue")] })
      .mockResolvedValueOnce({ data: [redis("cache"), redis("queue", true)] });
    const wrapper = mountDialog();

    await openDialog(wrapper);
    expect(item(wrapper, "queue").attributes("data-disabled")).toBe("false");

    await wrapper.setProps({ open: false });
    await openDialog(wrapper);

    expect(mocks.listForServer).toHaveBeenCalledTimes(2);
    expect(item(wrapper, "queue").attributes("data-disabled")).toBe("true");
  });

  it("does not end on an answer from an earlier open that arrived late", async () => {
    let answerFirst!: (value: unknown) => void;
    mocks.listForServer
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answerFirst = resolve;
        }),
      )
      .mockResolvedValue({ data: [redis("cache"), redis("queue", true)] });
    const wrapper = mountDialog();

    await openDialog(wrapper);
    await wrapper.setProps({ open: false });
    await openDialog(wrapper);
    expect(item(wrapper, "queue").attributes("data-disabled")).toBe("true");

    // The first open's answer says AOF is still off on `queue`.
    answerFirst({ data: [redis("cache"), redis("queue")] });
    await flushPromises();

    expect(mocks.listForServer).toHaveBeenCalledTimes(3);
    expect(item(wrapper, "queue").attributes("data-disabled")).toBe("true");
  });

  it("falls back to the source alone when the list cannot be loaded", async () => {
    mocks.listForServer.mockRejectedValue({ data: { message: "boom" } });
    const wrapper = mountDialog(redis("cache", true));
    await openDialog(wrapper);

    expect(mocks.error).toHaveBeenCalledWith("boom");
    expect(wrapper.findAll(".item")).toHaveLength(1);
    expect(restoreButton(wrapper).attributes("disabled")).toBeDefined();
  });
});
