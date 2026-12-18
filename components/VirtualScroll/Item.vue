<template>
  <div ref="domRef" class="dom-item">
    <slot name="item"></slot>
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
const emit = defineEmits(['onSizeChange']);

const domRef = ref(null);
let resizeObserver;

onMounted(() => {
  emit("onSizeChange", domRef.value);
  resizeObserver = new ResizeObserver(() => {
    emit("onSizeChange", domRef.value);
  });
  resizeObserver.observe(domRef.value);
})

onUnmounted(() => {
  resizeObserver?.disconnect();
})
</script>

<style scoped>
.dom-item {
  padding-bottom: 1rem;
  box-sizing: border-box;
}
</style>
