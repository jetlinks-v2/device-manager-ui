import type { TraceGroup } from './composables/useDeviceTraceLog'
export type TraceChainListProps = {
  traceGroups: TraceGroup[]
  deviceId?: string
  /** 由父级 useTraceReceivedTotal 提供的累加条数（与 Tab 角标一致） */
  receivedTotal: number
  mode?: 'realtime' | 'history'
  historyLoading?: boolean
  historyHasMore?: boolean
  /** 只读通信记录不允许打开指令调试。 */
  readOnly?: boolean
}
export type TraceChainListEvents = {
  (e: 'history-load-more'): void
}
