import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { computed, onMounted, reactive, ref, toRef, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DeploymentOutput from "~/components/shared/DeploymentOutput.vue";
import SharedDeploymentLogLines from "~/components/shared/DeploymentLogLines.vue";
import SharedDeploymentStepHelp from "~/components/shared/DeploymentStepHelp.vue";
import { createI18nStub } from "../helpers/i18n";

enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("onMounted", onMounted);
  vi.stubGlobal("reactive", reactive);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("toRef", toRef);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useI18n", createI18nStub);
});
afterEach(() => vi.unstubAllGlobals());

const initial = "Connecting\n** Install dependencies **\nInstalling packages\n";
const build = initial + "** Build assets **\nTransforming modules\n";

function render(raw = initial, status = "installing") {
  return mount(DeploymentOutput, {
    attachTo: document.body,
    props: { raw, status, error: "", waiting: false },
    global: {
      components: { SharedDeploymentLogLines, SharedDeploymentStepHelp },
    },
  });
}

describe("deployment output", () => {
  it("opens each heading as it arrives and respects manual choices as output continues", async () => {
    const view = render();
    await flushPromises();
    const steps = () => view.findAll("button[aria-controls^='step-output-']");
    const expansion = () => steps().map((b) => b.attributes("aria-expanded"));

    expect(
      view.get('[role="region"][aria-label="Deployment output"]').text(),
    ).toContain("Connecting");
    expect(expansion()).toEqual(["true"]);
    await view.setProps({ raw: build });
    expect(expansion()).toEqual(["false", "true"]);
    expect(steps()[1].text()).toContain("Running");

    await steps()[0].trigger("click");
    await steps()[1].trigger("click");
    await view.setProps({ raw: build + "Bundle written\n" });
    expect(expansion()).toEqual(["true", "false"]);
    await view.setProps({
      raw: build + "Bundle written\n** Activate release **\n",
    });
    expect(expansion()).toEqual(["true", "false", "true"]);
    expect(view.text()).toContain("Waiting for output");
    await view.setProps({ status: "finished" });
    expect(steps().some((b) => b.text().includes("Running"))).toBe(false);
  });

  it("keeps the step being read open until the reader returns to its bottom", async () => {
    const view = render();
    await flushPromises();
    const install = view
      .findAllComponents(SharedDeploymentLogLines)
      .find((pane) => pane.props("label") === "Install dependencies")!;
    install.vm.$emit("follow-change", false);
    await view.setProps({ raw: build });
    const expanded = () =>
      view
        .findAll("button[aria-controls^='step-output-']")
        .map((button) => button.attributes("aria-expanded"));
    expect(expanded()).toEqual(["true", "false"]);
    install.vm.$emit("follow-change", true);
    await flushPromises();
    expect(expanded()).toEqual(["false", "true"]);
    expect(view.text()).toContain("Transforming modules");
  });

  it("filters by step title or output and keeps headings bold in the full transcript", async () => {
    const title =
      "Install dependencies for the storefront background and scheduled workloads";
    const view = render(build.replace("Install dependencies", title));
    const find = view.get('input[type="search"]');
    await find.setValue("scheduled workloads");
    const result = view.get(
      "button[aria-expanded][aria-controls^='step-output-']",
    );
    expect(result.get("strong").text()).toBe(title);
    expect(result.get("strong").classes()).toContain("break-words");
    expect(view.get('[role="region"]').text()).toContain("Installing packages");
    await find.setValue("transforming modules");
    expect(
      view.get("button[aria-controls^='step-output-'] strong").text(),
    ).toBe("Build assets");
    expect(view.text()).not.toContain("Installing packages");
    await find.setValue("absent line");
    expect(view.text()).toContain("No matching lines");

    await find.setValue("");
    await view.get('[role="group"]').findAll("button")[1].trigger("click");
    const transcript = view.get('[role="region"][aria-label="Full log"]');
    expect(transcript.findAll("strong").map((s) => s.text())).toEqual([
      title,
      "Build assets",
    ]);
    expect(transcript.text()).toContain("Connecting");
    expect(transcript.text()).not.toContain("**");
  });

  it("opens heading help from the labeled button using a tap", async () => {
    const view = render();
    const help = view.get('button[aria-label="How deployment steps work"]');
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    await help.trigger("click");
    await flushPromises();
    const tooltip = document.querySelector('[role="tooltip"]');
    expect(tooltip?.textContent).toContain("echo '** Install dependencies **'");
    expect(tooltip?.textContent).toContain("on its own line");
  });

  it("shows the full log for an archived deployment without headings", async () => {
    const view = render(
      "::LAUNCH::deploy_step::building_image\nBuilding image\n",
      "finished",
    );
    await flushPromises();
    const [steps, full] = view.get('[role="group"]').findAll("button");
    expect(steps.element.disabled).toBe(true);
    expect(full.attributes("aria-pressed")).toBe("true");
    expect(view.get('[role="region"][aria-label="Full log"]').text()).toContain(
      "Building image",
    );
    expect(view.text()).not.toContain("::LAUNCH::");
  });

  it.each([false, true])(
    "follows an incoming heading unless full log was chosen (%s)",
    async (chooseFull) => {
      const view = render("Connecting\n** Install dep");
      const [steps, full] = view.get('[role="group"]').findAll("button");
      expect(steps.element.disabled).toBe(true);
      expect(full.attributes("aria-pressed")).toBe("true");
      expect(view.getComponent(SharedDeploymentLogLines).props("live")).toBe(
        true,
      );
      if (chooseFull) await full.trigger("click");
      await view.setProps({ raw: initial });
      expect(steps.element.disabled).toBe(false);
      expect(full.attributes("aria-pressed")).toBe(String(chooseFull));
      if (!chooseFull) {
        expect(
          view
            .get("button[aria-controls^='step-output-']")
            .attributes("aria-expanded"),
        ).toBe("true");
      }
    },
  );
});
