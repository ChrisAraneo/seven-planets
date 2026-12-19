<script setup lang="ts">
import { noop } from 'lodash-es';
import { onBeforeUnmount, onMounted, ref } from 'vue';

import { mountRenderer, unmountRenderer } from '@/render/renderer';
import { useUiStore } from '@/stores';
import { chain } from '@/utils/chain';

const canvas = ref<HTMLCanvasElement | null>(null);
const ui = useUiStore();

onMounted(() =>
  chain(canvas.value)
    .tap((element) => element && mountRenderer(element))
    .tap(() => ui.start())
    .thru(noop)
    .value(),
);

onBeforeUnmount(unmountRenderer);
</script>

<template>
  <canvas
    id="board"
    ref="canvas"
    width="1440"
    height="810"
    aria-label="Seven Planets"
  />
</template>
