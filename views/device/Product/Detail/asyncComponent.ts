import { defineAsyncComponent, type AsyncComponentLoader } from 'vue'
import PageRouteSkeleton from '@jetlinks-web-core/components/PageRouteSkeleton/index.vue'

function loadTab(loader: AsyncComponentLoader) {
  return defineAsyncComponent({ loader, loadingComponent: PageRouteSkeleton, delay: 0 })
}

const productModelTab = loadTab(() => import('./components/ProductModelTab.vue'))

export const tabs = {
  Documents: loadTab(() => import('./components/ProductDocumentsTab.vue')),
  Metrics: loadTab(() => import('./components/ProductMetricsTab.vue')),
  Metadata: productModelTab,
  Device: loadTab(() => import('./DeviceAccess/index.vue')),
  DataAnalysis: loadTab(() => import('./DataAnalysis/index.vue')),
  MetadataMap: productModelTab,
  AlarmRecord: loadTab(() => import('./components/ProductAlarmRecordsTab.vue')),
  Firmware: loadTab(() => import('../../Instance/Detail/Firmware/index.vue')),
  Invalid: loadTab(() => import('./components/ProductInvalidDataTab.vue')),
  AlarmConfig: loadTab(() => import('./components/ProductAlarmConfigTab.vue')),
  Dashboard: loadTab(() => import('./Dashboard/index.vue')),
};
