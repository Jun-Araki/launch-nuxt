import { flushPromises, shallowMount } from "@vue/test-utils";
import { computed, defineComponent, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateScheduler from "../../components/server/CreateScheduler.vue";
import type { Cron, Server } from "../../types";
import { createI18nStub } from "../helpers/i18n";

const api = vi.fn();
const canEdit = ref(true);
vi.mock("vue-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const savedScript = {
  id: "script-1",
  name: "Refresh cache",
  run_as: "root",
  content: "#!/bin/bash\necho latest",
};
const server = {
  id: "server-1",
  users: { root: "root", local: "captain" },
} as Server;
const savedCron = {
  id: "cron-1",
  user: "captain",
  source: "saved_script",
  script_id: "script-1",
  script_name: "Refresh cache",
  script_content: "#!/bin/bash\necho original",
  command: "",
  expression: "0 2 * * *",
  frequency: "daily_2am",
} as Cron;

const renderForm = (props: Record<string, unknown> = {}) =>
  shallowMount(CreateScheduler, {
    props: { server, open: true, hideTrigger: true, ...props },
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        Icon: true,
        Dialog: { template: "<div><slot /></div>" },
        SharedConfirmationDialog: defineComponent({
          setup(_, { expose }) {
            expose({ show: () => Promise.resolve({ ok: true }) });
            return () => null;
          },
        }),
        Button: { template: "<button><slot /></button>" },
        Input: {
          props: ["modelValue"],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        SharedCodeEditor: {
          props: ["modelValue", "readonly", "language"],
          template:
            '<textarea :value="modelValue" :readonly="readonly" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
      },
    },
  });

beforeEach(() => {
  canEdit.value = true;
  api
    .mockReset()
    .mockImplementation((path: string) =>
      Promise.resolve(
        path === "/scripts" ? { data: [savedScript] } : { data: {} },
      ),
    );
  vi.stubGlobal("$api", api);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("useCan", () => ({ canEdit }));
});

afterEach(() => vi.unstubAllGlobals());

describe("cron script sources", () => {
  it("blocks submission after the member loses editing permission", async () => {
    const wrapper = renderForm();
    await wrapper.get("#command").setValue("echo hello");
    canEdit.value = false;
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(
      api.mock.calls.some(([, options]) => options?.method === "POST"),
    ).toBe(false);
    expect(
      wrapper.get('button[type="submit"]').attributes("disabled"),
    ).toBeDefined();
    wrapper.unmount();
  });

  it("keeps existing command creation compatible", async () => {
    const wrapper = renderForm();
    await wrapper.get("#command").setValue("php /app/artisan schedule:run");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons", {
      method: "POST",
      body: {
        command: "php /app/artisan schedule:run",
        user: "captain",
        expression: "* * * * *",
      },
    });
  });

  it("sends multiline inline content verbatim without other source fields", async () => {
    const wrapper = renderForm();
    wrapper
      .findAllComponents({ name: "RadioGroup" })[0]
      .vm.$emit("update:modelValue", "inline_script");
    await flushPromises();
    const content = "#!/bin/bash\nprintf '%s\\n' \"hello\"\n  echo done\n";
    await wrapper.get("textarea").setValue(content);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons", {
      method: "POST",
      body: {
        script_content: content,
        user: "captain",
        expression: "* * * * *",
      },
    });
  });

  it("preselects a library script and its run-as user when opened from the server", async () => {
    const wrapper = renderForm({ scriptId: savedScript.id });
    await flushPromises();
    expect(wrapper.get("textarea").element.value).toBe(savedScript.content);
    expect(wrapper.get("textarea").attributes("readonly")).toBeDefined();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons", {
      method: "POST",
      body: { script_id: "script-1", user: "root", expression: "* * * * *" },
    });
  });

  it("schedules root scripts as root when the provider uses an unprivileged SSH login", async () => {
    const wrapper = renderForm({
      server: { ...server, users: { root: "ubuntu", local: "captain" } },
      scriptId: savedScript.id,
    });
    await flushPromises();
    const users = wrapper
      .findAllComponents({ name: "SelectItem" })
      .map((option) => option.props("value"));
    expect(users).toContain("root");
    expect(users).toContain("ubuntu");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons", {
      method: "POST",
      body: { script_id: "script-1", user: "root", expression: "* * * * *" },
    });
    wrapper.unmount();
  });

  it("preserves an existing provider account when editing a schedule", async () => {
    const wrapper = renderForm({
      server: { ...server, users: { root: "ubuntu", local: "captain" } },
      cron: { ...savedCron, user: "ubuntu" },
    });
    await flushPromises();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons/cron-1", {
      method: "PUT",
      body: { user: "ubuntu", expression: "0 2 * * *" },
    });
    wrapper.unmount();
  });

  it("preserves the saved copy and custom schedule when editing a job", async () => {
    const wrapper = renderForm({ cron: savedCron });
    await flushPromises();
    expect(wrapper.get("textarea").element.value).toBe(
      savedCron.script_content,
    );
    expect(
      wrapper.get<HTMLInputElement>("#custom_expression").element.value,
    ).toBe("0 2 * * *");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons/cron-1", {
      method: "PUT",
      body: { user: "captain", expression: "0 2 * * *" },
    });
  });

  it("only refreshes a saved copy when the user chooses the latest version", async () => {
    const wrapper = renderForm({ cron: savedCron });
    await flushPromises();
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Use latest library version")!
      .trigger("click");
    expect(wrapper.get("textarea").element.value).toBe(savedScript.content);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons/cron-1", {
      method: "PUT",
      body: { user: "captain", expression: "0 2 * * *", script_id: "script-1" },
    });
  });

  it("allows schedule changes after the original library script is deleted", async () => {
    api.mockImplementation((path: string) =>
      Promise.resolve({ data: path === "/scripts" ? [] : {} }),
    );
    const wrapper = renderForm({ cron: savedCron });
    await flushPromises();
    expect(wrapper.get("textarea").element.value).toBe(
      savedCron.script_content,
    );
    await wrapper.get("#custom_expression").setValue("0 4 * * *");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons/cron-1", {
      method: "PUT",
      body: { user: "captain", expression: "0 4 * * *" },
    });
  });

  it("turns a saved snapshot into editable inline content without changing the library", async () => {
    const wrapper = renderForm({ cron: savedCron });
    await flushPromises();
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Edit as inline script")!
      .trigger("click");
    expect(wrapper.get("textarea").element.value).toBe(
      savedCron.script_content,
    );
    await wrapper.get("textarea").setValue("echo customised");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(api).toHaveBeenCalledWith("/servers/server-1/crons/cron-1", {
      method: "PUT",
      body: {
        user: "captain",
        expression: "0 2 * * *",
        script_content: "echo customised",
      },
    });
    expect(api.mock.calls.filter(([path]) => path === "/scripts")).toHaveLength(
      1,
    );
  });
});
