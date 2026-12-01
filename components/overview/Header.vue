<script setup lang="ts">
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";

const props = defineProps<{
  name: string;
  details: string[];
  repository?: string | null;
  repositoryName?: string;
  https?: { label: string; configured: boolean } | null;
}>();
const { t } = useI18n();
const tooltipOpen = ref(false);
const repositoryUrl = computed(() => {
  if (!props.repository) return null;
  try {
    const value = props.repository.trim();
    const githubPath = /^(?:git@github\.com:)?([\w.-]+\/[\w.-]+)$/.exec(value);
    const url = new URL(
      githubPath ? "https://github.com/" + githubPath[1] : value,
    );
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/\.git$/, "");
    return url;
  } catch {
    return null;
  }
});
</script>
<template>
  <header class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
    <div class="min-w-0 max-w-full space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="min-w-0 break-words text-2xl font-semibold tracking-tight">
          {{ name }}
        </h1>
        <a
          v-if="repositoryUrl"
          :href="repositoryUrl.href"
          target="_blank"
          rel="noopener noreferrer"
          class="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2"
          :aria-label="
            t('site.laravelOperations.openRepository', {
              name: repositoryName || repositoryUrl.hostname,
            })
          "
        >
          <Icon
            :name="
              repositoryUrl.hostname === 'github.com'
                ? 'simple-icons:github'
                : 'lucide:git-branch'
            "
            class="size-4"
          />
        </a>
        <slot name="status" />
      </div>
      <div
        class="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground"
      >
        <template v-for="(detail, index) in details" :key="index">
          <span v-if="index" aria-hidden="true">·</span
          ><span>{{ detail }}</span>
        </template>
        <TooltipProvider v-if="https">
          <Tooltip v-model:open="tooltipOpen"
            ><TooltipTrigger as-child>
              <button
                type="button"
                class="grid size-6 place-items-center rounded hover:bg-muted focus-visible:ring-2"
                :class="
                  https.configured && 'text-emerald-700 dark:text-emerald-300'
                "
                :aria-label="https.label"
                @click="tooltipOpen = true"
              >
                <Icon
                  :name="https.configured ? 'lucide:lock' : 'lucide:lock-open'"
                  class="size-4"
                />
              </button> </TooltipTrigger
            ><TooltipContent>{{ https.label }}</TooltipContent></Tooltip
          >
        </TooltipProvider>
      </div>
    </div>
    <slot name="actions" />
  </header>
</template>
