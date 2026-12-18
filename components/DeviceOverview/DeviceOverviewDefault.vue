<template>
  <div class="device-overview-default">
    <DeviceOverviewProperties :rows="propertyRows" :device-id="deviceId" :preview="preview" :scope="scope"
      :source-loading="propertyLoading && !propertyRows.length" :source-error="Boolean(propertyError)" @retry-source="retryProperties">
      <template #actions>
        <a-button v-if="canConfigure" type="text" size="small" @click="openProperties">{{ t('IotDeviceDetail.overview.viewAllProperties') }}</a-button>
        <slot name="presentation" />
      </template>
      <template v-if="canConfigure && showMetrics" #after-properties>
        <div class="device-overview-default__metrics">
          <DeviceOverviewMetrics :key="JSON.stringify([deviceId, scope])" :device-id="deviceId" :preview-limit="5" @open-all="openMetrics" />
        </div>
      </template>
      <template #panels="{ range }">
        <DeviceOverviewCommunication :preview="preview" :range="range">
          <template #current>
            <DeviceOverviewObservation :device-id="deviceId" :preview="preview" :scope="scope" />
          </template>
          <template #alarms>
            <DeviceOverviewAlarms compact :overview="alarmOverview" :loading="alarmLoading" :error="Boolean(alarmError)"
              :can-navigate="canConfigure" @retry="retryAlarms" @open="openAlarms" />
          </template>
        </DeviceOverviewCommunication>
      </template>
    </DeviceOverviewProperties>
  </div>
</template>

<script setup lang="ts">
import { computed, toRef, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RealtimePropertyRow } from '@device-manager-ui/views/device/list/components/device-detail/iotDeviceDetail.types'
import { useDeviceDetailWidget } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/useDeviceDetailWidget'
import { useOverviewConfiguration } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/useOverviewConfiguration'
import DeviceOverviewCommunication from './DeviceOverviewCommunication.vue'
import DeviceOverviewProperties from './DeviceOverviewProperties.vue'
import DeviceOverviewAlarms from './DeviceOverviewAlarms.vue'
import DeviceOverviewObservation from './DeviceOverviewObservation.vue'
import DeviceOverviewMetrics from './DeviceOverviewMetrics.vue'

const props = defineProps({ deviceId: { type: String, required: true }, properties: Array as PropType<RealtimePropertyRow[]>, preview: Boolean, scope: String, showMetrics: Boolean })
const { t } = useI18n()
const property = useDeviceDetailWidget('Properties', computed(() => undefined), toRef(props, 'preview'))
const alarms = useDeviceDetailWidget('RecentAlarms', computed(() => undefined), toRef(props, 'preview'))
const propertyRows = computed(() => props.preview ? property.properties.value : props.properties ?? property.properties.value)
const { canConfigure, openProperties, openAlarms, openMetrics } = useOverviewConfiguration(toRef(props, 'deviceId'), toRef(props, 'preview'))
const { loading: propertyLoading, error: propertyError, retry: retryProperties } = property
const { alarmOverview, loading: alarmLoading, error: alarmError, retry: retryAlarms } = alarms
</script>

<style scoped>
.device-overview-default { min-width: 0; }
.device-overview-default__metrics { min-width:0; padding:var(--space-3); border:1px solid var(--jet-theme-border-color-1); border-radius:var(--r-3); background:var(--jet-theme-bg-container); }
</style>
