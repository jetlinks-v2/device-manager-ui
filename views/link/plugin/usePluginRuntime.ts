import { computed, shallowRef, ref } from 'vue'
import { useTimestamp } from '@vueuse/core'
import { useVisibleSubscription } from '@jetlinks-web-core/hooks/useVisibleSubscription'
import { getRequestHeaders } from '@jetlinks-web-core/utils/request-context'
import { observePluginRuntime, retryPluginRuntime, type PluginDriverRecord, type PluginRuntimeInfo, type PluginRuntimeTargets } from '../../../api/link/pluginRuntime'
import { pluginAvailability, pluginRuntimeError, pluginDriverMetadata } from './runtimeState'
import { useDiagnosticScope } from '../diagnostics/useDiagnosticScope'
import { useI18n } from 'vue-i18n'

/** 公共订阅管理可见需求和交付；驱动修订、节点覆盖与运行状态由本模块解释。 */
export function usePluginRuntime(drivers: () => PluginDriverRecord[], instances = false, metadata = false,
  targets?: () => PluginRuntimeTargets) {
  const rows = shallowRef<PluginRuntimeInfo[]>([])
  const error = shallowRef('')
  const busy = ref('')
  const loading = ref(new Set<string>())
  const coverage = shallowRef<PluginRuntimeInfo[]>([])
  const scope = useDiagnosticScope()
  const { t } = useI18n()
  const now = useTimestamp({ interval: 1000 })
  const seen = new Map<string, Set<string>>(), nodeErrors = new Map<string, string>()
  let previousTarget = '', previousIdentity = ''
  const stream = useVisibleSubscription<PluginRuntimeInfo | PluginRuntimeInfo[]>({
    key: () => drivers().length ? JSON.stringify([
      drivers().map(driver => [driver.id, driver.runtimeRevision]), targets?.(), scope.value, getRequestHeaders(),
    ]) : undefined,
    source: () => observePluginRuntime(drivers().map(driver => driver.id), instances, metadata, targets?.()),
    reset(enabled) {
      error.value = ''; coverage.value = []; loading.value = new Set()
      seen.clear(); nodeErrors.clear()
      const ids = drivers().map(driver => driver.id).filter(Boolean)
      const identity = JSON.stringify([scope.value, getRequestHeaders()])
      const target = JSON.stringify(targets?.())
      if (target !== previousTarget || identity !== previousIdentity) rows.value = []
      previousTarget = target; previousIdentity = identity
      rows.value = enabled && ids.length ? rows.value.filter(row => ids.includes(row.driverId)) : []
      if (enabled) loading.value = new Set(ids.filter(id => !rows.value.some(row => row.driverId === id)))
    },
    next(values) {
      const ids = new Set(drivers().map(driver => driver.id))
      const records = new Map(rows.value.filter(row => !row.receivedAt || Date.now() - row.receivedAt < 15000).map(row => [key(row), row]))
      for (const value of values) for (const node of Array.isArray(value) ? value : [value]) {
        if (!node?.driverId || !node.serverId || !ids.has(node.driverId)) continue
        loading.value.delete(node.driverId)
        if (instances && node.kind === 'node') {
          coverage.value = [...coverage.value.filter(row => row.serverId !== node.serverId), node]
          if (node.status === 'ready' || node.status === 'unsupported') {
            for (const [id, row] of records) if (row.serverId === node.serverId && (node.status === 'unsupported' || !seen.get(node.serverId)?.has(id))) records.delete(id)
            nodeErrors.delete(node.serverId)
          } else {
            for (const [id, row] of records) if (row.serverId === node.serverId) records.set(id, { ...row, available: false, status: 'unknown' })
            nodeErrors.set(node.serverId, `${node.serverId}: ${node.error || node.status}`)
          }
          seen.delete(node.serverId)
          error.value = [...nodeErrors.values()].join('; ')
          continue
        }
        if (instances) {
          if (!seen.has(node.serverId)) seen.set(node.serverId, new Set())
          seen.get(node.serverId)!.add(key(node))
        }
        records.set(key(node), { ...node, receivedAt: Date.now() })
      }
      rows.value = [...records.values()]
    },
    error(reason) {
      error.value = pluginRuntimeError(reason) || t('pluginRuntime.readFailed')
      loading.value.clear()
      rows.value = rows.value.map(row => ({ ...row, status: 'unknown', available: false }))
    },
    complete() {
      loading.value.clear()
      rows.value = rows.value.map(row => ({ ...row, status: 'unknown', available: false }))
    },
  })
  function key(row: PluginRuntimeInfo) { return [row.driverId, row.serverId, row.instanceKey || ''].join(':') }
  const status = computed(() => Object.fromEntries(drivers().map(driver => [driver.id,
    pluginAvailability(rows.value.filter(row => row.driverId === driver.id), driver.runtimeRevision, now.value)])))
  const descriptions = computed(() => Object.fromEntries(drivers().map(driver => [driver.id,
    pluginDriverMetadata(rows.value.filter(row => row.driverId === driver.id), driver.runtimeRevision, now.value)])))
  async function retry(id: string, node: PluginRuntimeInfo) {
    busy.value = node.serverId
    try { await retryPluginRuntime(id, node); stream.refresh() }
    catch (reason) { error.value = pluginRuntimeError(reason) || t('pluginRuntime.readFailed') }
    finally { busy.value = '' }
  }
  return { rows, error, status, descriptions, refresh: stream.refresh, retry, busy, pending: stream.pending, loading,
    limitReached: computed(() => coverage.value.some(node => node.limitReached)) }
}
