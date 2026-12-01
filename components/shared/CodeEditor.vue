<script setup lang="ts">
import { Codemirror } from "vue-codemirror";
import { EditorView } from "@codemirror/view";
import { StreamLanguage } from "@codemirror/language";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { yaml } from "@codemirror/lang-yaml";
import { EditorState, type Extension } from "@codemirror/state";
import { githubDark, githubLight } from "@uiw/codemirror-theme-github";

interface Props {
  disabled?: boolean;
  readonly?: boolean;
  language?: "text" | "shell" | "yaml" | "properties";
  ariaLabel?: string;
  masked?: boolean;
  placeholder?: string;
  lineNumbers?: boolean;
  foldGutter?: boolean;
  lineWrapping?: boolean;
  class?: string;
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  readonly: false,
  language: "text",
  ariaLabel: "",
  class: "",
  masked: false,
  placeholder: "",
  lineNumbers: true,
  foldGutter: true,
  lineWrapping: true,
});

const modelValue = defineModel<string>({ default: "" });

const editorView = ref<EditorView | null>(null);

const handleReady = (payload: { view: EditorView }) => {
  editorView.value = payload.view;
};

// Insert text at current cursor position
const insertAtCursor = (text: string) => {
  if (!editorView.value || props.disabled || props.readonly) return;

  const { state } = editorView.value;
  const selection = state.selection.main;
  const from = selection.from;
  const to = selection.to;

  editorView.value.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
  });

  // Focus the editor after insertion
  editorView.value.focus();
};

defineExpose({
  insertAtCursor,
});

const colorMode = useColorMode();

const theme = computed(() => {
  return colorMode.value === "dark" ? githubDark : githubLight;
});

const basicSetup = computed(() => ({
  lineNumbers: props.lineNumbers,
  foldGutter: props.foldGutter,
  highlightSelectionMatches: true,
  highlightActiveLine: !props.disabled && !props.readonly,
  highlightActiveLineGutter: !props.disabled && !props.readonly,
  allowMultipleSelections: true,
}));

const extensions = computed(() => {
  const exts: Extension[] = [EditorState.readOnly.of(props.readonly)];
  if (props.language === "shell") exts.push(StreamLanguage.define(shell));
  if (props.language === "properties")
    exts.push(StreamLanguage.define(properties));
  if (props.language === "yaml") exts.push(yaml());
  if (props.ariaLabel)
    exts.push(
      EditorView.contentAttributes.of({ "aria-label": props.ariaLabel }),
    );
  exts.push(theme.value);
  if (props.lineWrapping) {
    exts.push(EditorView.lineWrapping);
  }
  return exts;
});

// Generate a key to force re-mount when settings change
const editorKey = computed(
  () => `${props.lineNumbers}-${props.foldGutter}-${colorMode.value}`,
);
</script>

<template>
  <div
    :class="[
      'relative overflow-hidden rounded-md border',
      props.class,
      { 'no-line-numbers': !lineNumbers },
    ]"
  >
    <Codemirror
      :key="editorKey"
      v-model="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      :extensions="extensions"
      :basic-setup="basicSetup"
      :class="[
        'h-full w-full text-sm leading-relaxed',
        { 'masked-content': masked },
      ]"
      @ready="handleReady"
    />
    <div
      v-if="disabled"
      class="absolute inset-0 flex items-center justify-center rounded-md bg-background/50"
    />
  </div>
</template>

<style>
.cm-editor {
  height: 100%;
  outline: none !important;
}
.cm-scroller {
  overflow: auto;
}
.masked-content .cm-content {
  -webkit-text-security: disc;
  text-security: disc;
}
/* Hide line numbers when not needed */
.no-line-numbers .cm-lineNumbers {
  display: none !important;
}
.no-line-numbers .cm-gutters {
  display: none !important;
}
</style>
