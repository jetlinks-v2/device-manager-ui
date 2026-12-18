<template>
  <a-collapse :bordered="false" class="communication-message">
    <a-collapse-panel key="message">
      <template #header>
        <div class="communication-message__header">
          <span>{{ label || traceObservationStepLabel(event, labelOperation, t) }}</span>
          <span class="communication-message__time">{{ formatDisplayEventTime(event) }}</span>
        </div>
      </template>
      <DeviceTraceObservation :observation="event.observation" />
      <TracePayloadViewer v-if="event.detail" :content="event.detail" :has-error="!!event.error"
        :error-text="event.message || ''" toolbar-mode="minimal" />
      <a-alert v-if="event.error && event.message" type="error" show-icon :message="event.message" />
    </a-collapse-panel>
  </a-collapse>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceCommunicationEntry } from '../api/deviceCommunication'
import DeviceTraceObservation from './DeviceTraceObservation.vue'
import TracePayloadViewer from '../views/device/Instance/Detail/DeviceAccess/TracePayloadViewer.vue'
import { normalizeDeviceTraceEvent } from '../views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog'
import { createTraceOperationLabel, formatDisplayEventTime } from '../views/device/Instance/Detail/DeviceAccess/traceOperationLabels'
import { traceObservationStepLabel } from '../utils/deviceTraceObservation'

/** 公开的单条通信报文阅读组件；不查询历史、不订阅消息、不执行设备操作。 */
const props = defineProps<{ entry: DeviceCommunicationEntry; label?: string }>()
const { t } = useI18n()
const labelOperation = createTraceOperationLabel(t)
const event = computed(() => normalizeDeviceTraceEvent({ ...props.entry, detail: undefined, key: props.entry.spanId }, props.entry.detail))
</script>
<style scoped>
.communication-message { min-width: 0; }
.communication-message__header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-2); }
.communication-message__time { color: var(--jet-theme-text-secondary); }
</style>
