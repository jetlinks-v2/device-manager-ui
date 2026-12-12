<template>
  <div class="device-overview-default">
    <DeviceOverviewProperties :rows="propertyRows" :device-id="deviceId" :preview="preview" :scope="scope"
      :source-loading="propertyLoading && !propertyRows.length" :source-error="Boolean(propertyError)" @retry-source="retryProperties">
      <template #actions>
        <a-button v-if="canConfigure" type="text" size="small" @click="openProperties">{{ t('IotDeviceDetail.overview.viewAllProperties') }}</a-button>
        <slot name="presentation" />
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

const props = defineProps({ deviceId: { type: String, required: true }, properties: Array as PropType<RealtimePropertyRow[]>, preview: Boolean, scope: String })
const { t } = useI18n()
const property = useDeviceDetailWidget('Properties', computed(() => undefined), toRef(props, 'preview'))
const alarms = useDeviceDetailWidget('RecentAlarms', computed(() => undefined), toRef(props, 'preview'))
const propertyRows = computed(() => props.preview ? property.properties.value : props.properties ?? property.properties.value)
const { canConfigure, openProperties, openAlarms } = useOverviewConfiguration(toRef(props, 'deviceId'), toRef(props, 'preview'))
const { loading: propertyLoading, error: propertyError, retry: retryProperties } = property
const { alarmOverview, loading: alarmLoading, error: alarmError, retry: retryAlarms } = alarms
</script>

<style scoped>
.device-overview-default { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
</style>
