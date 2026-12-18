<template>
  <div class="device-overview-tools">
    <a-dropdown v-model:open="open" :trigger="['click']">
      <a-button type="text" size="small" :aria-label="`${ariaLabel} · ${currentLabel}`" :aria-expanded="open" aria-haspopup="menu" @keydown.esc.stop.prevent="open = false">
        <AIcon type="ClockCircleOutlined" aria-hidden="true" />{{ currentLabel }}<AIcon type="DownOutlined" aria-hidden="true" />
      </a-button>
      <template #overlay>
        <a-menu selectable :selected-keys="[range]" @click="selectRange" @keydown.esc.stop.prevent="open = false">
          <a-menu-item v-for="option in options" :key="option.value">{{ option.label }}</a-menu-item>
        </a-menu>
      </template>
    </a-dropdown>
    <slot />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
type Range = '1h' | '24h' | '7d'
const props = defineProps({ range: { type: String as PropType<Range>, required: true }, options: { type: Array as PropType<Array<{ label: string; value: Range }>>, required: true }, ariaLabel: { type: String, required: true } })
const emit = defineEmits<{ 'update:range': [value: Range] }>()
const open = ref(false)
const currentLabel = computed(() => props.options.find(item => item.value === props.range)?.label ?? props.range)
const selectRange = ({ key }: { key: unknown }) => {
  const value = String(key) as Range
  if (props.options.some(item => item.value === value)) emit('update:range', value)
  open.value = false
}
</script>
<style scoped>
.device-overview-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2); min-width: 0; }
</style>
