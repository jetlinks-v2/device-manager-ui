// 运行监控插卡可复用的采集和仪表盘能力；宿主不依赖任何插卡模块。
export { useMBeanCollection } from './views/link/diagnostics/collection/useMBeanCollection'
export { normalizeMBeans } from './views/link/diagnostics/normalize'
export { diagnosticErrorState } from './views/link/diagnostics/status'
export { diagnosticResult } from './api/link/diagnostics'
export { nodeDashboardCatalog, nodeDashboardGrid, nodeOverviewLayout, type NodeOverviewLayout } from './views/link/diagnostics/overview/nodeOverviewDashboard'
export { default as NodeSummaryCard } from './views/link/diagnostics/overview/NodeSummaryCard.vue'
export { default as NodeOverviewGroup } from './views/link/diagnostics/overview/NodeOverviewGroup.vue'
