import { defineAsyncComponent } from 'vue'
import { config } from './config'

export const DeviceDetailMetrics = { name: config.type, component: defineAsyncComponent(() => import('./Metrics.vue')) }
export const DeviceDetailMetricsConfig = [{ name: config.type, direct: true, component: defineAsyncComponent(() => import('../components/DeviceDetailConfig.vue')) }]
export const DeviceDetailMetricsConfigProps = config
