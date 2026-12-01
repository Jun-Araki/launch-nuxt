<script setup lang="ts">
defineProps<{ icon: string; label: string }>();
</script>

<template>
  <tr
    role="row"
    class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b px-3 py-3 sm:table-row sm:p-0"
  >
    <th
      scope="row"
      role="rowheader"
      class="min-w-0 text-left font-medium sm:px-4 sm:py-3.5"
    >
      <div class="flex items-center gap-2.5">
        <Icon
          :name="icon"
          class="size-[18px] shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span class="min-w-0 break-words">{{ label }}</span>
      </div>
    </th>
    <td
      role="cell"
      class="col-start-1 row-start-2 min-w-0 pl-7 text-muted-foreground sm:px-4 sm:py-3.5"
    >
      <slot name="state" />
    </td>
    <td
      role="cell"
      class="col-start-2 row-span-2 row-start-1 self-center sm:px-4 sm:py-3.5"
    >
      <slot name="action" />
    </td>
  </tr>
</template>
