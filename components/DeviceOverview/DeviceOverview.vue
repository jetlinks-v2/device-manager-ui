<template>
  <section ref="host" class="device-overview" @pointerup="syncCustomLayoutFlag" @keyup="syncCustomLayoutFlag" :aria-label="t('IotDeviceDetail.overview.aria')">
    <div v-if="active && !preview && usePersonalLayout" class="device-overview__presentation">
      <a-radio-group :value="presentation" size="small" @update:value="setPresentation">
        <a-radio-button value="recommended">{{ t('deviceOverviewVisual.recommended') }}</a-radio-button>
        <a-radio-button value="personal">{{ t('deviceOverviewVisual.personal') }}</a-radio-button>
      </a-radio-group>
      <button v-if="!loading && !errors.length && hasPersonalLayout" type="button" class="device-overview-reset" @click="resetLayout">
        <AIcon type="ReloadOutlined" aria-hidden="true" />
        <span>{{ t('IotDeviceDetail.overview.resetLayout') }}</span>
      </button>
    </div>
    <div v-if="loading && usePersonalLayout" class="device-overview-skeleton" aria-busy="true">
      <div class="device-overview-skeleton__row">
        <div v-for="i in 4" :key="i" class="device-overview-skeleton__tile" />
      </div>
      <div class="device-overview-skeleton__pair">
        <div class="device-overview-skeleton__panel" />
        <div class="device-overview-skeleton__panel" />
      </div>
    </div>
    <div v-else-if="errors.length && usePersonalLayout" class="device-overview-error" role="alert">
      <strong>{{ t('deviceDetailDashboard.loadError') }}</strong>
      <button type="button" class="device-overview-reset" @click="reload">{{ t('deviceDetailDashboard.retry') }}</button>
    </div>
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
const { presentation, hasPersonalLayout, setPresentation, layoutRevision, syncCustomLayoutFlag, resetLayout } = useDeviceOverviewLayout(context.scope, storageKey)
const canvasIdentity = computed(() => JSON.stringify([storageKey.value, layoutRevision.value, props.active && !props.preview, props.refreshKey]))
const defaultIdentity = computed(() => JSON.stringify([props.deviceId, props.preview, props.refreshKey]))
const usePersonalLayout = computed(() => !props.preview && presentation.value === 'personal')
</script>

<style scoped>
.device-overview { min-width: 0; width: 100%; container: device-overview / inline-size; }
.device-overview__presentation { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: var(--space-3); margin-bottom: var(--space-3); }
.device-overview-reset {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--r-pill, 999px);
  background: var(--shell-control-bg, #f2f3f5);
  color: var(--shell-ink-1, #1f2329);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1);
}
.device-overview-reset:hover { background: var(--shell-control-hover, #e5e6eb); }
.device-overview-reset:active { transform: scale(0.97); }
.device-overview-reset:focus-visible { outline: 2px solid var(--shell-input-focus-border, #1677ff); outline-offset: 2px; }
.device-overview-skeleton { display: grid; gap: 16px; }
.device-overview-skeleton__row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.device-overview-skeleton__pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.device-overview-skeleton__tile,
.device-overview-skeleton__panel {
  border-radius: var(--r-5, 14px);
  background: linear-gradient(90deg, var(--shell-surface-subtle, #f7f8fa) 25%, var(--shell-control-bg, #f2f3f5) 50%, var(--shell-surface-subtle, #f7f8fa) 75%);
  background-size: 200% 100%;
  animation: overview-shimmer 1.4s ease infinite;
}
.device-overview-skeleton__tile { height: 96px; }
.device-overview-skeleton__panel { height: 220px; }
.device-overview-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 16rem;
  border-radius: var(--r-5, 14px);
  background: var(--shell-surface-subtle, #f7f8fa);
  color: var(--shell-ink-2, #4e5969);
  font-size: 13px;
}
@keyframes overview-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}
@media (max-width: 900px) {
  .device-overview-skeleton__row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .device-overview-skeleton__pair { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .device-overview-reset,
  .device-overview-skeleton__tile,
  .device-overview-skeleton__panel { transition: none; animation: none; }
}
</style>
