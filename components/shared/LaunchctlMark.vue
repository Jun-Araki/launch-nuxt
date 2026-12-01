<script setup lang="ts">
import { useId } from "vue";

const controlMask = `launchctl-mark-${useId()}`;
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="32"
    height="32"
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <mask
        :id="controlMask"
        x="0"
        y="0"
        width="32"
        height="32"
        maskUnits="userSpaceOnUse"
      >
        <rect width="32" height="32" fill="white" />
        <path
          d="M18.6 9.2a3.5 3.5 0 1 0 4.8 0M21 7.5v4"
          stroke="black"
          stroke-width="1.6"
          stroke-linecap="round"
        />
      </mask>
    </defs>
    <g fill="currentColor" :mask="`url(#${controlMask})`">
      <path
        d="m13.1 9.6-4.9.8c-1.5.3-2.7 1.2-3.5 2.5l-1.9 3.3 8.1.5Zm9.3 9.3-.8 4.9c-.3 1.5-1.2 2.7-2.5 3.5l-3.3 1.9-.5-8.1Z"
      />
      <path d="M11.2 18.1C13.4 9.9 20 3.1 29.2 2.8c-.3 9.2-7.1 15.8-15.3 18Z" />
      <path d="m9.8 21.1 1.1 1.1c-1.5 4-4.7 6.1-8.1 7 1-3.4 3-6.6 7-8.1Z" />
    </g>
  </svg>
</template>
