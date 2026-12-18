<template>
  <section ref="host" class="device-overview" :aria-label="t('IotDeviceDetail.overview.aria')">
    <div v-if="active && !preview && usePersonalLayout" class="device-overview__presentation">
      <a-radio-group :value="presentation" size="small" @update:value="setPresentation">
        <a-radio-button value="recommended">{{ t('deviceOverviewVisual.recommended') }}</a-radio-button>
        <a-radio-button value="personal">{{ t('deviceOverviewVisual.personal') }}</a-radio-button>
      </a-radio-group>
    </div>
    <div v-if="loading && usePersonalLayout" class="device-overview__state"><a-spin /></div>
    <CloudEmpty v-else-if="errors.length && usePersonalLayout" :description="t('deviceDetailDashboard.loadError')">
      <a-button @click="reload">{{ t('deviceDetailDashboard.retry') }}</a-button>
    </CloudEmpty>
    <template v-else-if="active || preview">
      <DashBoardCanvas v-if="usePersonalLayout" :key="canvasIdentity" :model-value="dashboard" :catalog="catalog"
      :editable="false" :layout-editable="active && !preview" :storage-key="storageKey" :append-missing-layout-ids="appendMissingLayoutIds" :preview-mode="preview" scroll-mode="page" />
      <DeviceOverviewDefault v-else :key="defaultIdentity" :device-id="deviceId" :properties="properties" :preview="preview" :scope="context.scope.value" :show-metrics="metricSupported">
        <template v-if="active && !preview" #presentation>
          <TableActions>
            <template #trigger="{ open }">
              <a-button type="text" size="small" :aria-label="t(hasPersonalLayout ? 'deviceOverviewVisual.personal' : 'deviceOverviewVisual.customizeLayout')" :aria-expanded="open">
                <template #icon><AIcon type="EllipsisOutlined" /></template>
              </a-button>
            </template>
            <TableActionsItem><a-button type="text" size="small" @click="setPresentation('personal')">{{ t(hasPersonalLayout ? 'deviceOverviewVisual.personal' : 'deviceOverviewVisual.customizeLayout') }}</a-button></TableActionsItem>
          </TableActions>
        </template>
      </DeviceOverviewDefault>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import { DashBoardCanvas } from '@jetlinks-web-core/components/DashBoardCanvas'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import TableActions, { TableActionsItem } from '@jetlinks-web-core/components/TableActions'
import type { RealtimePropertyRow } from '@device-manager-ui/views/device/list/components/device-detail/iotDeviceDetail.types'
import { provideDeviceDetailContext } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/context'
import { useDeviceDetailDashboard } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/useDeviceDetailDashboard'
import { typeOf } from '@device-manager-ui/visDashboard/DeviceDetail/shared'
import { useMetricSupport } from '@device-manager-ui/hooks/useMetricSupport'
import DeviceOverviewDefault from './DeviceOverviewDefault.vue'
import { useDeviceOverviewLayout } from './useDeviceOverviewLayout'

const props = defineProps({
  deviceId: { type: String, required: true },
  properties: Array as PropType<RealtimePropertyRow[]>,
  active: { type: Boolean, default: true },
  preview: Boolean,
  refreshKey: { type: Number, default: 0 },
})

const { t } = useI18n()
const host = ref<HTMLElement>()
const { width } = useElementSize(host)
const readable = computed(() => props.active && !props.preview ? props.deviceId : '')
const context = props.properties
  ? provideDeviceDetailContext(readable, computed(() => props.properties ?? []))
  : provideDeviceDetailContext(readable)
const appendMissingLayoutIds = [typeOf('Metrics')]
const metricSupported = useMetricSupport(() => Boolean(readable.value))
const { catalog, dashboard, storageKey, loading, errors, reload } = useDeviceDetailDashboard(context, width, metricSupported)
const canvasIdentity = computed(() => JSON.stringify([storageKey.value, props.active && !props.preview, props.refreshKey]))
const defaultIdentity = computed(() => JSON.stringify([props.deviceId, props.preview, props.refreshKey]))
const { presentation, hasPersonalLayout, setPresentation } = useDeviceOverviewLayout(context.scope, storageKey)
const usePersonalLayout = computed(() => !props.preview && presentation.value === 'personal')
</script>

<style scoped>
.device-overview { min-width: 0; width: 100%; container: device-overview / inline-size; }
.device-overview__state { display: grid; place-items: center; min-height: 20rem; }
.device-overview__presentation { display: flex; justify-content: flex-end; margin-bottom: var(--space-3); }
</style>
