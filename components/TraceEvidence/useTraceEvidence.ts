import { watch, type Ref } from 'vue'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import type { TraceSpan } from '@jetlinks-web-core/components/RuntimeDiagnostics'
import { queryTrace, queryEdgeTrace, type EdgeTraceTarget } from '../../api/link/diagnostics'
import { useTraceWorkspace } from '../../views/link/Tracing/useTraceWorkspace'
import { useDiagnosticScope } from '../../views/link/diagnostics/useDiagnosticScope'
import { diagnosticErrorState } from '../../views/link/diagnostics/status'

/** 已知链路的只读嵌入；权限由原追踪/代理端点校验，不借用宿主的业务权限。 */
export function useTraceEvidence(traceId: Ref<string>, active: Ref<boolean>, proxyNodeId: Ref<string | undefined>) {
  const scope = useDiagnosticScope(), auth = useAuthStore()
  const valid = () => /^(?:[a-f\d]{16}|[a-f\d]{32})$/i.test(traceId.value) && !!scope.value.accountId
  const workspace = useTraceWorkspace({
    limit: 1,
    allowed: valid,
    errorState: diagnosticErrorState,
    load: (id, signal) => {
      if (!proxyNodeId.value) return queryTrace(id, signal)
      const target: EdgeTraceTarget = { key: `device:${proxyNodeId.value}`, thingType: 'device', thingId: proxyNodeId.value }
      return queryEdgeTrace(target, id, signal).then(spans => spans.map(span => ({ ...span, edgeSource: target })))
    },
    edge: { load: queryEdgeTrace },
  })
  watch([traceId, proxyNodeId, () => scope.value.accountId, () => scope.value.projectId, () => auth.permissions], () => {
    workspace.reset()
    if (active.value && valid()) workspace.open(traceId.value)
  }, { immediate: true, deep: true })
  watch(active, visible => {
    if (!visible) { workspace.suspend(); return }
    if (!workspace.active.value && valid()) workspace.open(traceId.value)
    workspace.resume()
  })
  function select(span?: TraceSpan) {
    if (workspace.active.value) workspace.active.value.selectedId = span && 'key' in span && typeof span.key === 'string' ? span.key : span?.id ?? ''
  }
  return { tab: workspace.active, refresh: workspace.refresh, retryEdge: workspace.retryEdge, select }
}
