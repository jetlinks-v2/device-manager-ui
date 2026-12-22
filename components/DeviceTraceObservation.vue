<template>
  <a-descriptions v-if="items.length" :column="1" size="small" class="device-trace-observation">
    <a-descriptions-item v-for="item in items" :key="item.key" :label="item.label">
      <a-typography-text :copyable="['snapshot.requestId', 'sip.callId', 'onvif.requestId'].includes(item.key)">
        {{ item.value }}
      </a-typography-text>
    </a-descriptions-item>
  </a-descriptions>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { traceObservationItems, type TraceObservation } from '../utils/deviceTraceObservation'

const props = defineProps<{ observation?: TraceObservation }>()
const { t } = useI18n()
const items = computed(() => traceObservationItems(props.observation, t))
</script>

<style scoped>
.device-trace-observation {
  margin-block: 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
