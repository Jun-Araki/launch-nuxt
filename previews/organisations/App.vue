<script setup>
import { Toaster } from "vue-sonner";
const { user } = useAuth();
const { open } = useSettingsSheet();
</script>
<template>
  <nav class="border-b border-border bg-background">
    <div class="flex h-16 items-center justify-between px-4 lg:px-8">
      <div class="flex min-w-0 items-center gap-1">
        <a
          href="#"
          aria-label="launchctl dashboard"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <SharedLaunchctlMark class="h-8 w-8" />
        </a>
        <SharedOrganisationSwitcher />
      </div>
      <SharedOrganisationAvatar :name="user.name" />
    </div>
    <div class="flex gap-8 overflow-x-auto px-4 lg:px-8">
      <button
        v-for="(label, index) in ['Dashboard', 'Servers', 'Domains', 'Scripts']"
        :key="label"
        class="flex items-center gap-2 border-b-2 py-4 text-sm"
        :class="
          index === 0
            ? 'border-foreground'
            : 'border-transparent text-muted-foreground'
        "
      >
        <Icon
          :name="
            [
              'lucide:layout-dashboard',
              'lucide:server',
              'lucide:globe',
              'lucide:scroll-text',
            ][index]
          "
          class="h-4 w-4"
        />{{ label }}
      </button>
    </div>
  </nav>
  <main class="mx-auto max-w-6xl p-8">
    <p class="mb-3 text-xs uppercase tracking-widest text-muted-foreground">
      Local component preview · sample data
    </p>
    <h1 class="text-2xl font-semibold">{{ user.current_team.name }}</h1>
    <p class="mt-2 text-sm text-muted-foreground">
      Try the organisation switcher beside the logo, or open organisation
      settings.
    </p>
    <button
      class="mt-6 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      @click="open('teams')"
    >
      Manage organisation
    </button>
    <p class="mt-4 max-w-xl text-xs text-muted-foreground">
      Rendered from the worktree's Vue components and Tailwind styles. Preview
      actions only change temporary sample data; reload to reset.
    </p>
  </main>
  <SettingsSheet />
  <Toaster theme="dark" />
</template>
