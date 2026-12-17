import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import type { TraceSpan } from '@jetlinks-web-core/components/RuntimeDiagnostics'
import { queryTrace, queryEdgeTrace, type EdgeTraceTarget } from '../../api/link/diagnostics'
import { useTraceWorkspace } from '../../views/link/Tracing/useTraceWorkspace'
import { useDiagnosticScope } from '../../views/link/diagnostics/useDiagnosticScope'
import { diagnosticErrorState } from '../../views/link/diagnostics/status'
import { queryTraceHistory, traceHistorySavingEnabled } from '../../api/link/traceHistory'
import { isDeviceCommunicationSpan } from '../../api/link/deviceCommunication'

/** 已知链路的只读嵌入；权限由原追踪/代理端点校验，不借用宿主的业务权限。 */
export function useTraceEvidence(traceId: Ref<string>, active: Ref<boolean>, proxyNodeId: Ref<string | undefined>, deviceId: Ref<string | undefined> = ref(), communicationsOnly = false) {
  const scope = useDiagnosticScope(), auth = useAuthStore()
  const history = ref<{ loaded: number; total: number; page: number; savingEnabled?: boolean; loadingMore?: boolean; moreError?: boolean }>()
  let moreRequest: AbortController | undefined
  const cancelMore = () => { moreRequest?.abort(); moreRequest = undefined; if (history.value) history.value.loadingMore = false }
  const valid = () => /^(?:[a-f\d]{16}|[a-f\d]{32})$/i.test(traceId.value) && !!scope.value.accountId && (!communicationsOnly || !!deviceId.value)
  const workspace = useTraceWorkspace({
    limit: 1,
    allowed: valid,
    errorState: diagnosticErrorState,
    load: async (id, signal) => {
      const device = deviceId.value, proxy = proxyNodeId.value
      const target: EdgeTraceTarget | undefined = proxy ? { key: `device:${proxy}`, thingType: 'device', thingId: proxy } : undefined
      const values = target ? await queryEdgeTrace(target, id, signal).then(values => values.map(span => ({ ...span, edgeSource: target }))) : await queryTrace(id, signal)
      const spans = communicationsOnly ? values.filter(span => isDeviceCommunicationSpan(span, device || '')) : values
      if (signal.aborted) return []
      history.value = undefined
      if (spans.length || !device) return spans
      history.value = { loaded: 0, total: 0, page: 0 }
      const page = await queryTraceHistory(device, id, 0, signal, proxy)
      if (signal.aborted) return []
      history.value = { loaded: page.count, total: page.total, page: 0 }
      if (!page.spans.length) {
        const enabled = await traceHistorySavingEnabled(device, signal, proxy)
        if (!signal.aborted && history.value) history.value.savingEnabled = enabled
      }
      return page.spans
    },
    edge: communicationsOnly ? undefined : { load: queryEdgeTrace },
  })
  watch([traceId, proxyNodeId, deviceId, () => scope.value.accountId, () => scope.value.projectId, () => auth.permissions], () => {
    cancelMore(); history.value = undefined
    workspace.reset()
    if (active.value && valid()) workspace.open(traceId.value)
  }, { immediate: true, deep: true })
  watch(active, visible => {
    if (!visible) { cancelMore(); workspace.suspend(); return }
    if (!workspace.active.value && valid()) workspace.open(traceId.value)
    workspace.resume()
  })
  function select(span?: TraceSpan) {
    if (workspace.active.value) workspace.active.value.selectedId = span && 'key' in span && typeof span.key === 'string' ? span.key : span?.id ?? ''
  }
  function refresh() {
    cancelMore(); history.value = undefined
    if (workspace.active.value) { workspace.active.value.data = undefined; workspace.active.value.selectedId = '' }
    return workspace.refresh()
  }
  async function loadMore() {
    const state = history.value, tab = workspace.active.value, device = deviceId.value
    if (!active.value || !state || !tab || !device || moreRequest || state.loaded >= state.total) return
    const request = new AbortController(); moreRequest = request; state.loadingMore = true; state.moreError = false
    try {
      const page = await queryTraceHistory(device, tab.traceId, state.page + 1, request.signal, proxyNodeId.value)
      if (request.signal.aborted || moreRequest !== request || history.value !== state) return
      const values = new Map((tab.data ?? []).map(span => [span.spanId, span]))
      page.spans.forEach(span => values.set(span.spanId, span)); tab.data = [...values.values()]
      state.page++; state.loaded += page.count; state.total = page.count ? page.total : state.loaded
    } catch (error) {
      if (request.signal.aborted || moreRequest !== request || history.value !== state) return
      const result = diagnosticErrorState(error)
      if (result.status === 'forbidden' || result.status === 'unsupported') { tab.data = undefined; tab.state = result; state.total = state.loaded }
      else state.moreError = true
    } finally { if (moreRequest === request) { moreRequest = undefined; state.loadingMore = false } }
  }
  onScopeDispose(cancelMore)
  return { tab: workspace.active, history, refresh, loadMore, retryEdge: workspace.retryEdge, select }
}
