<template>
  <DeviceBatchOperationModal v-if="model" :model="model" @start="operation.start" @retry="operation.retry"
    @close="operation.close" @stop="operation.stop" @continue="model.confirmStop = false" />
</template>
<script setup lang="ts">
import DeviceBatchOperationModal from '../../list/components/DeviceBatchOperationModal.vue'
import { useLegacyDeviceProcess, type LegacyProcessProps } from './useLegacyDeviceProcess'
const props = defineProps<LegacyProcessProps>()
const emit = defineEmits(['close', 'save'])
const operation = useLegacyDeviceProcess(props, emit)
const { model } = operation
</script>
