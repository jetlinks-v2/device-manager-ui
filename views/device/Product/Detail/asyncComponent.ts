import { createDetailAsyncTab } from '@jetlinks-web-core/components'

const productModelTab = createDetailAsyncTab(() => import('./components/ProductModelTab.vue'), { bodyPreset: 'table' })

export const tabs = {
  Documents: createDetailAsyncTab(() => import('./components/ProductDocumentsTab.vue'), { bodyPreset: 'table' }),
  Metrics: createDetailAsyncTab(() => import('./components/ProductMetricsTab.vue'), { bodyPreset: 'table' }),
  Metadata: productModelTab,
  Device: createDetailAsyncTab(() => import('./DeviceAccess/index.vue'), { bodyPreset: 'split' }),
  DataAnalysis: createDetailAsyncTab(() => import('./DataAnalysis/index.vue'), { bodyPreset: 'split' }),
  MetadataMap: productModelTab,
  AlarmRecord: createDetailAsyncTab(() => import('./components/ProductAlarmRecordsTab.vue'), { bodyPreset: 'table' }),
  Firmware: createDetailAsyncTab(() => import('../../Instance/Detail/Firmware/index.vue'), { bodyPreset: 'table' }),
  Invalid: createDetailAsyncTab(() => import('./components/ProductInvalidDataTab.vue'), { bodyPreset: 'table' }),
  AlarmConfig: createDetailAsyncTab(() => import('./components/ProductAlarmConfigTab.vue'), { bodyPreset: 'table' }),
  Dashboard: createDetailAsyncTab(() => import('./Dashboard/index.vue'), { bodyPreset: 'dashboard' }),
}
