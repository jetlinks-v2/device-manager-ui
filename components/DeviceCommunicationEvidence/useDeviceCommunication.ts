import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import { useDiagnosticScope } from '../../views/link/diagnostics/useDiagnosticScope'
import { communicationSavingEnabled, queryDeviceCommunication, type DeviceCommunicationEntry } from '../../api/deviceCommunication'

export type CommunicationStatus = 'empty' | 'loading' | 'ready' | 'forbidden' | 'unsupported' | 'error'

/** 只读设备通信历史；隐藏即取消，身份/项目/设备变化丢弃旧结果，快照模式由调用方禁用读取。 */
export function useDeviceCommunication(deviceId: Ref<string>, traceId: Ref<string>, proxyNodeId: Ref<string | undefined>, active: Ref<boolean>) {
  const scope = useDiagnosticScope(), auth = useAuthStore()
  const entries = ref<DeviceCommunicationEntry[]>([]), status = ref<CommunicationStatus>('empty')
  const history = ref<{ loaded: number; total: number; page: number; savingEnabled?: boolean; loadingMore?: boolean; moreError?: boolean }>()
  let request: AbortController | undefined, loaded = false
  const valid = () => !!deviceId.value && /^[a-f\d]{32}$/i.test(traceId.value) && !!scope.value.accountId
  function cancel() { request?.abort(); request = undefined; if (history.value) history.value.loadingMore = false }
  function errorStatus(error: unknown): CommunicationStatus {
    const value = error as { status?: number; response?: { status?: number } }
    const code = value?.response?.status ?? value?.status
    return code === 401 || code === 403 ? 'forbidden' : code === 404 || code === 501 ? 'unsupported' : 'error'
  }
  async function read(more = false) {
    if (!active.value || !valid() || request) return
    const state = history.value
    if (more && (!state || state.loaded >= state.total)) return
    const controller = new AbortController(); request = controller
    if (more && state) { state.loadingMore = true; state.moreError = false } else status.value = 'loading'
    const pageIndex = more && state ? state.page + 1 : 0
    try {
      const page = await queryDeviceCommunication(deviceId.value, traceId.value, pageIndex, controller.signal, proxyNodeId.value)
      if (controller.signal.aborted || request !== controller) return
      const values = new Map((more ? entries.value : []).map(entry => [entry.spanId, entry]))
      page.entries.forEach(entry => values.set(entry.spanId, entry)); entries.value = [...values.values()]
      history.value = { loaded: (more ? state?.loaded || 0 : 0) + page.count, total: page.total, page: pageIndex }
      if (!page.count && more) history.value.total = history.value.loaded
      if (!entries.value.length) {
        const enabled = await communicationSavingEnabled(deviceId.value, controller.signal, proxyNodeId.value)
        if (controller.signal.aborted || request !== controller) return
        history.value.savingEnabled = enabled
      }
      status.value = entries.value.length ? 'ready' : 'empty'; loaded = true
    } catch (error) {
      if (controller.signal.aborted || request !== controller) return
      const failure = errorStatus(error)
      if (more && failure === 'error' && history.value) history.value.moreError = true
      else { entries.value = []; status.value = failure; history.value = undefined; loaded = true }
    } finally { if (request === controller) { request = undefined; if (history.value) history.value.loadingMore = false } }
  }
  function reset() { cancel(); entries.value = []; history.value = undefined; status.value = 'empty'; loaded = false }
  watch([deviceId, traceId, proxyNodeId, () => scope.value.accountId, () => scope.value.projectId, () => auth.permissions], () => {
    reset(); if (active.value) void read()
  }, { immediate: true, deep: true })
  watch(active, visible => { if (!visible) cancel(); else if (!loaded) void read() })
  onScopeDispose(cancel)
  return { entries, status, history, refresh: () => { reset(); return read() }, loadMore: () => read(true) }
}
