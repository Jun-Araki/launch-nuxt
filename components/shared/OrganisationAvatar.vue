<script setup lang="ts">
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
defineProps<{ name?: string; src?: string | null }>();
</script>
<template>
  <Avatar
    shape="square"
    class="h-8 w-8 shrink-0 rounded-lg border border-border/70"
  >
    <AvatarImage
      v-if="src"
      :src="src"
      :alt="name || ''"
      class="bg-white !object-contain p-[10%]"
    />
    <AvatarFallback
      class="flex h-full w-full items-center justify-center text-xs font-semibold text-primary"
      >{{
        (name || "O")
          .split(" ")
          .map((p) => p[0])
          .join("")
          .slice(0, 2)
          .toUpperCase()
      }}</AvatarFallback
    >
  </Avatar>
</template>
