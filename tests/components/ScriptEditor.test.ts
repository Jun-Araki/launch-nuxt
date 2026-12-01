import { Codemirror } from "vue-codemirror";
import { shallowMount } from "@vue/test-utils";
import { computed, ref } from "vue";
import { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ScriptEditor from "../../components/shared/CodeEditor.vue";

beforeEach(() => {
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useColorMode", () => ({ value: "light" }));
});
afterEach(() => vi.unstubAllGlobals());

it("provides shell parsing and a read-only preview without a blocking overlay", () => {
  const wrapper = shallowMount(ScriptEditor, {
    props: {
      modelValue: '# comment\necho "hello"',
      language: "shell",
      readonly: true,
    },
  });
  const editor = wrapper.findComponent(Codemirror);
  const state = EditorState.create({
    doc: '# comment\necho "hello"',
    extensions: editor.props("extensions"),
  });
  expect(state.facet(EditorState.readOnly)).toBe(true);
  expect(syntaxTree(state).toString().toLowerCase()).toContain("comment");
  expect(wrapper.find(".absolute.inset-0").exists()).toBe(false);
  wrapper.unmount();
});

it.each(["yaml", "properties"] as const)(
  "retains %s highlighting for existing editor consumers",
  (language) => {
    const wrapper = shallowMount(ScriptEditor, { props: { language } });
    const editor = wrapper.findComponent(Codemirror);
    const state = EditorState.create({
      doc: language === "yaml" ? "name: sample" : "KEY=value",
      extensions: editor.props("extensions"),
    });
    expect(state.facet(EditorState.readOnly)).toBe(false);
    expect(syntaxTree(state).length).toBeGreaterThan(0);
    wrapper.unmount();
  },
);
