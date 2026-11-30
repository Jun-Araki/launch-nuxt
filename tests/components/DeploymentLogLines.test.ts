import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { onMounted, toRef, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DeploymentLogLines from "~/components/shared/DeploymentLogLines.vue";

enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.stubGlobal("onMounted", onMounted);
  vi.stubGlobal("toRef", toRef);
  vi.stubGlobal("watch", watch);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return parseFloat(this.style.height) || 0;
    },
  );
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return Math.min(this.scrollHeight, 96);
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function lines(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    raw: String(index + 1),
    text: `Output ${index + 1}`,
    heading: false,
  }));
}

describe("live deployment log scrolling", () => {
  it("follows from mount, pauses as soon as the reader moves up, and resumes at the bottom", async () => {
    const pane = mount(DeploymentLogLines, {
      props: { label: "Full log", live: true, lines: lines(100) },
    });
    const el = pane.element as HTMLElement;
    const bottom = () => el.scrollHeight - el.clientHeight;
    await flushPromises();
    expect(el.scrollTop).toBe(bottom());
    expect(pane.text()).toContain("Output 100");
    expect(pane.text()).not.toContain("Output 50");

    // A stream update can arrive before the browser dispatches the scroll event.
    el.scrollTop = bottom() - 8;
    const readingAt = el.scrollTop;
    await pane.setProps({ lines: lines(140) });
    expect(el.scrollTop).toBe(readingAt);
    expect(pane.emitted("follow-change")).toEqual([[false]]);
    await pane.trigger("scroll");
    await pane.setProps({ lines: lines(150) });
    expect(el.scrollTop).toBe(readingAt);

    el.scrollTop = bottom();
    await pane.trigger("scroll");
    await pane.setProps({ lines: lines(175) });
    await flushPromises();
    expect(el.scrollTop).toBe(bottom());
    expect(pane.text()).toContain("Output 175");
    expect(pane.emitted("follow-change")).toEqual([[false], [true]]);
  });

  it("leaves filtered output in place and follows when live output becomes active", async () => {
    const pane = mount(DeploymentLogLines, {
      props: { label: "Full log", live: false, lines: lines(100) },
    });
    const el = pane.element as HTMLElement;
    await flushPromises();
    expect(el.scrollTop).toBe(0);
    el.scrollTop = 48;
    await pane.trigger("scroll");
    await pane.setProps({ lines: lines(120) });
    expect(el.scrollTop).toBe(48);
    await pane.setProps({ live: true });
    await flushPromises();
    expect(el.scrollTop).toBe(el.scrollHeight - el.clientHeight);
  });

  it("reports catching up on a paused step after the next step starts", async () => {
    const pane = mount(DeploymentLogLines, {
      props: { label: "Install dependencies", live: true, lines: lines(40) },
    });
    const el = pane.element as HTMLElement;
    await flushPromises();
    el.scrollTop = 144;
    await pane.trigger("scroll");
    await pane.setProps({ live: false });
    expect(el.scrollTop).toBe(144);
    el.scrollTop = el.scrollHeight - el.clientHeight;
    await pane.trigger("scroll");
    expect(pane.emitted("follow-change")).toEqual([[false], [true]]);
  });
});
