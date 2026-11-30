<template>
  <DeviceBatchOperationModal v-if="model" :model="model" @start="operation.start" @retry="operation.retry"
    @close="operation.close" @stop="operation.stop" @continue="model.confirmStop = false" />
</template>
<script setup lang="ts">
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceQueryTerm } from '../../../../api/device'
import DeviceBatchOperationModal from '../../list/components/DeviceBatchOperationModal.vue'
import { useDeviceBatchOperation } from '../../list/hooks/useDeviceBatchOperation'
const props = defineProps<{ api: string; type: string; data: { terms?: DeviceQueryTerm[] } }>()
const emit = defineEmits(['close', 'save'])
const { t } = useI18n()
const operation = useDeviceBatchOperation(() => emit('save'))
const { model } = operation
watch(() => props.api, api => {
  if (api) operation.open({ action: props.type === 'active' ? 'enable' : 'sync', terms: props.data.terms ?? [],
    scopeLabel: t('DeviceBatch.currentQuery'), streamUrl: api }, true)
}, { immediate: true })
watch(model, (value, previous) => { if (!value && previous) emit('close') })
</script>
