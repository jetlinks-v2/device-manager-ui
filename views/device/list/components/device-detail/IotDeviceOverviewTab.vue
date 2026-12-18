<template>
  <section ref="host" class="device-overview-dashboard" :aria-label="t('IotDeviceDetail.overview.aria')" @pointerup="syncCustomLayoutFlag" @keyup="syncCustomLayoutFlag">
    <div v-if="!loading && !errors.length && hasCustomLayout" class="device-overview-toolbar">
      <button type="button" class="device-overview-reset" @click="handleResetLayout">
        <AIcon type="ReloadOutlined" aria-hidden="true" />
        <span>{{ t('IotDeviceDetail.overview.resetLayout') }}</span>
      </button>
    </div>
    <div v-if="loading" class="device-overview-skeleton" aria-busy="true">
      <div class="device-overview-skeleton__row">
        <div v-for="i in 4" :key="i" class="device-overview-skeleton__tile" />
      </div>
      <div class="device-overview-skeleton__pair">
        <div class="device-overview-skeleton__panel" />
        <div class="device-overview-skeleton__panel" />
      </div>
    </div>
    <div v-else-if="errors.length" class="device-overview-error" role="alert">
      <strong>{{ t('deviceDetailDashboard.loadError') }}</strong>
      <button type="button" class="device-overview-reset" @click="reload">{{ t('deviceDetailDashboard.retry') }}</button>
    </div>
    <DashBoardCanvas
      v-else
      :key="`${storageKey}:${layoutRevision}`"
      :model-value="dashboard"
      :catalog="catalog"
      :editable="false"
      :layout-editable="true"
      :storage-key="storageKey"
      :preview-mode="false"
    />
  </section>
</template>
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import { DashBoardCanvas } from '@jetlinks-web-core/components/DashBoardCanvas'
import { onlyMessage } from '@jetlinks-web/utils'
import type { IotDevice } from '../../types'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import type { OverviewPropertyMode } from '@device-manager-ui/utils/deviceThingModel'
import { provideDeviceDetailContext } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/context'
import { useDeviceDetailDashboard } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/useDeviceDetailDashboard'

const props = defineProps({
  device: { type: Object as PropType<IotDevice>, required: true },
  properties: { type: Array as PropType<RealtimePropertyRow[]>, required: true },
  propertyMode: { type: String as PropType<OverviewPropertyMode>, default: undefined },
  totalPropertyCount: { type: Number, default: undefined },
})
const { t } = useI18n(), host = ref<HTMLElement>()
const { width } = useElementSize(host)
const context = provideDeviceDetailContext(
  computed(() => props.device.id),
  computed(() => props.properties),
  computed(() => props.propertyMode ?? (props.properties.some(item => item.focused) ? 'focused' : props.properties.length ? 'preview' : 'empty')),
  computed(() => props.totalPropertyCount ?? props.properties.length),
)
const { catalog, dashboard, storageKey, layoutRevision, hasCustomLayout, syncCustomLayoutFlag, resetLayout, loading, errors, reload } = useDeviceDetailDashboard(context, width)

function handleResetLayout() {
  resetLayout()
  onlyMessage(t('IotDeviceDetail.overview.resetLayoutDone'))
}
</script>
<style scoped>
.device-overview-dashboard { min-width: 0; width: 100%; }
.device-overview-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 10px;
}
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
.device-overview-dashboard :deep(.dashboard-card-layout),
.device-overview-dashboard :deep(.dashboard-card-content) { height: auto; overflow: visible; }
.device-overview-dashboard :deep(.dashboard-grid) { min-height: 0; overflow-x: clip; overflow-y: visible; }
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
