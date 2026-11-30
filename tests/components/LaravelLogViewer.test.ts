import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import LaravelLogViewer from "~/components/site/LaravelLogViewer.vue";
import { createI18nStub } from "../helpers/i18n";

const mocks = vi.hoisted(() => ({ canDelete: false, confirm: vi.fn() }));
vi.mock("~/composables/useCan", () => ({
  useCan: () => ({ canDelete: ref(mocks.canDelete) }),
}));

const api = vi.fn();
const endpoint = "/servers/server-1/sites/site-1/logs/laravel";
const active = "laravel-2026-11-30.log";
const archived = "laravel-2026-11-29.log";
const failure = {
  offset: 100,
  raw: '[2026-11-30 16:02:00] production.ERROR: Checkout failed {"request_at":"2026-11-30 16:01:59"}\n\n[stacktrace]\n#0 CheckoutController.php:42\n',
};
const warning = {
  offset: 200,
  raw: "[2026-11-30 16:01:00] production.WARNING: Slow request\n",
};
const older = {
  offset: 0,
  raw: "[2026-11-30 15:33:00] production.INFO: Job finished\n",
};

const page = (
  entries = [warning, failure],
  file = active,
  nextCursor = "",
) => ({
  data: { files: [active, archived], file, entries, next_cursor: nextCursor },
});
const mountViewer = () =>
  mount(LaravelLogViewer, {
    props: { serverId: "server-1", siteId: "site-1" },
    global: {
      stubs: {
        Icon: true,
        SharedConfirmationDialog: {
          methods: { show: mocks.confirm },
          template: "<div />",
        },
      },
    },
  });

enableAutoUnmount(afterEach);
beforeEach(() => {
  api.mockReset();
  mocks.confirm.mockReset();
  mocks.canDelete = false;
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("$api", api);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Laravel site log viewer", () => {
  it("shows a loading message initially and keeps entries visible during refresh", async () => {
    let finishInitialLoad!: (result: ReturnType<typeof page>) => void;
    let finishRefresh!: (result: ReturnType<typeof page>) => void;
    api
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishInitialLoad = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishRefresh = resolve;
          }),
      );
    const wrapper = mountViewer();

    expect(wrapper.get('[role="status"]').text()).toContain(
      "Loading Laravel logs",
    );
    expect(wrapper.find('input[type="search"]').exists()).toBe(false);
    finishInitialLoad(page());
    await flushPromises();

    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Refresh")!
      .trigger("click");
    expect(wrapper.findAll("details")).toHaveLength(2);
    expect(wrapper.text()).toContain("Refreshing…");
    expect(wrapper.text()).not.toContain("Loading Laravel logs");
    finishRefresh(page([older]));
    await flushPromises();
    expect(wrapper.get("summary").text()).toContain("Job finished");
  });

  it("shows timestamps in descending order and keeps full searchable entry details", async () => {
    api.mockResolvedValueOnce(page(undefined, active, "older-cursor"));
    api.mockResolvedValueOnce(page([older]));
    const wrapper = mountViewer();
    await flushPromises();

    expect(wrapper.findAll("time").map((row) => row.text())).toEqual([
      "2026-11-30 16:02:00",
      "2026-11-30 16:01:00",
    ]);
    expect(wrapper.get("details pre").element.textContent).toBe(failure.raw);
    expect(wrapper.text()).not.toContain("Clear log");

    await wrapper.get('input[type="search"]').setValue("CheckoutController");
    expect(wrapper.findAll("details")).toHaveLength(1);
    expect(wrapper.get("summary").text()).toContain("Checkout failed");
    await wrapper.get('select[aria-label="Log level"]').setValue("WARNING");
    expect(wrapper.text()).toContain("No loaded entries match your filters.");
    await wrapper.get('select[aria-label="Log level"]').setValue("");
    await wrapper.get('input[type="search"]').setValue("");

    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Load older entries")!
      .trigger("click");
    await flushPromises();
    expect(api).toHaveBeenLastCalledWith(
      endpoint,
      expect.objectContaining({
        query: { file: active, cursor: "older-cursor" },
      }),
    );
    expect(wrapper.findAll("details")).toHaveLength(3);
    expect(wrapper.findAll("summary")[2].text()).toContain("Job finished");
  });

  it("clears only the selected file after confirmation and reloads its entries", async () => {
    mocks.canDelete = true;
    mocks.confirm
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });
    api
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page([older], archived))
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce(page([], archived));
    const wrapper = mountViewer();
    await flushPromises();
    await wrapper.get('select[aria-label="Log file"]').setValue(archived);
    await flushPromises();

    const clear = wrapper
      .findAll("button")
      .find((button) => button.text() === "Clear log")!;
    await clear.trigger("click");
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(2);

    await clear.trigger("click");
    await flushPromises();
    expect(mocks.confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        description: expect.stringContaining(archived),
        destructive: true,
      }),
    );
    expect(api).toHaveBeenNthCalledWith(3, `${endpoint}/${archived}`, {
      method: "DELETE",
    });
    expect(api).toHaveBeenNthCalledWith(
      4,
      endpoint,
      expect.objectContaining({
        query: { file: archived },
      }),
    );
    expect(wrapper.text()).toContain("No Laravel log entries yet.");
  });

  it("keeps entries on an unchanged refresh and follows a newly created daily log", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const nextFile = "laravel-2026-12-01.log";
    const nextEntry = {
      offset: 0,
      raw: "[2026-12-01 00:01:00] production.INFO: New day\n",
    };
    api
      .mockResolvedValueOnce({ data: { ...page().data, revision: "original" } })
      .mockResolvedValueOnce({ data: { ...page([]).data, unchanged: true } })
      .mockResolvedValueOnce({
        data: {
          ...page([nextEntry], nextFile).data,
          files: [nextFile, active, archived],
        },
      });
    const wrapper = mountViewer();
    await flushPromises();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(api).toHaveBeenLastCalledWith(
      endpoint,
      expect.objectContaining({
        query: { revision: "original" },
      }),
    );
    expect(wrapper.findAll("details")).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(
      wrapper.get<HTMLSelectElement>('select[aria-label="Log file"]').element
        .value,
    ).toBe(nextFile);
    expect(wrapper.get("summary").text()).toContain("New day");
  });
});
