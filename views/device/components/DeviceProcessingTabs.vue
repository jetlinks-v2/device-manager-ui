<template>
  <DeviceDetailTabs v-if="sections.length > 1 && sections.some(section => section.key === activeKey)"
    class="device-processing-tabs" variant="line" :active-key="activeKey" :tab-bar-style="{ margin: 0 }"
    @change="emit('change', String($event))">
    <a-tab-pane v-for="section in sections" :key="section.key">
      <template #tab><AIcon :type="section.icon" aria-hidden="true" /><span>{{ $t(section.labelKey) }}</span></template>
    </a-tab-pane>
  </DeviceDetailTabs>
</template>

<script setup lang="ts">
import DeviceDetailTabs from './DeviceDetailTabs.vue'
import type { DeviceProcessingSection } from './deviceProcessingTabs'

defineProps<{ sections: readonly DeviceProcessingSection[]; activeKey: string }>()
const emit = defineEmits<{ change: [key: string] }>()
</script>

<style scoped>
.device-processing-tabs :deep(> .ant-tabs-content-holder) { display: none; }
</style>
