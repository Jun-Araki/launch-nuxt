import { flushPromises, mount } from "@vue/test-utils";
import { onMounted, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProvisioningScripts from "../../components/server/ProvisioningScripts.vue";
import { validProvisioningScripts } from "../../utils/provisioningScripts";

const saved = {
  id: "saved-1",
  name: "Install tools",
  run_as: "root",
  content: "apt-get install -y jq",
};
beforeEach(() => {
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("onMounted", onMounted);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("$api", vi.fn().mockResolvedValue({ data: [saved] }));
});
afterEach(() => vi.unstubAllGlobals());

const passthrough = { template: "<div><slot /></div>" };
const setup = (modelValue: object[] = []) =>
  mount(ProvisioningScripts, {
    props: { modelValue },
    global: {
      stubs: {
        Button: { template: "<button><slot /></button>" },
        Icon: true,
        Label: passthrough,
        Input: true,
        Select: {
          ...passthrough,
          props: ["modelValue"],
          emits: ["update:modelValue"],
        },
        SelectTrigger: passthrough,
        SelectValue: true,
        SelectContent: passthrough,
        SelectItem: passthrough,
        SharedCodeEditor: true,
      },
    },
  });

describe("server provisioning scripts", () => {
  it("rejects incomplete, ambiguous or oversized setup sequences", () => {
    expect(validProvisioningScripts([])).toBe(true);
    expect(validProvisioningScripts([{ script_id: "" }])).toBe(false);
    expect(validProvisioningScripts([{ name: "Tool", content: "  " }])).toBe(
      false,
    );
    expect(validProvisioningScripts([{ content: "echo hi" }])).toBe(false);
    expect(
      validProvisioningScripts([{ script_id: "saved", content: "echo hi" }]),
    ).toBe(false);
    expect(
      validProvisioningScripts(
        Array.from({ length: 21 }, () => ({ script_id: "saved" })),
      ),
    ).toBe(false);
    expect(
      validProvisioningScripts([
        { script_id: "saved" },
        { name: "Tool", content: "echo hi", run_as: "local" },
      ]),
    ).toBe(true);
  });

  it("lets users reorder and remove saved and inline steps without losing their content", async () => {
    const steps = [
      { script_id: saved.id },
      { name: "Finish", content: "echo done", run_as: "local" as const },
    ];
    const wrapper = setup(steps);
    await flushPromises();
    await wrapper
      .findAll('[aria-label="server.create.setupScripts.moveUp"]')[1]
      .trigger("click");
    expect(wrapper.emitted("update:modelValue")?.[0][0]).toEqual([
      steps[1],
      steps[0],
    ]);
    await wrapper
      .findAll('[aria-label="server.create.setupScripts.remove"]')[0]
      .trigger("click");
    expect(wrapper.emitted("update:modelValue")?.[1][0]).toEqual([steps[0]]);
    wrapper.unmount();
  });

  it("keeps inline script creation available when loading the library fails", async () => {
    vi.stubGlobal("$api", vi.fn().mockRejectedValue(new Error("offline")));
    const wrapper = setup();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("loadError");
    const add = wrapper
      .findAll("button")
      .find((button) => button.text().includes("addInline"))!;
    expect(add.attributes("disabled")).toBeUndefined();
    await add.trigger("click");
    expect(wrapper.emitted("update:modelValue")?.[0][0]).toEqual([
      {
        name: "",
        run_as: "root",
        content: "#!/usr/bin/env bash\nset -euo pipefail\n\n",
      },
    ]);
    wrapper.unmount();
  });
});
