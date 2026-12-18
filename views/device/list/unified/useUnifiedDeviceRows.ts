import { onScopeDispose, ref, type Ref } from 'vue'
import { queryDeviceRows_api, type DeviceQueryTerm } from '../../../../api/device'
import { queryRuntimeDevices_api } from '../../../../api/deviceGroup'
import type { DeviceListProvider, UnifiedDevice } from '../../../../deviceListProvider'

export const deviceListBatchSize = 50
export type DeviceDetailState = 'loading' | 'ready' | 'error'
export type DeviceListRuntimeState = { state: DeviceDetailState; connectedAt?: number; lastActivityAt?: number }
type QueryContext = { type: string; provider?: DeviceListProvider; terms: DeviceQueryTerm[]; baseTerms: DeviceQueryTerm[] }
export type DeviceRowsSnapshot = { rows: UnifiedDevice[]; nextPage: number; cursor?: string; hasMore: boolean; details: Record<string, DeviceDetailState>; runtime: Record<string, DeviceListRuntimeState> }

/** 有界游标批次与精确统计解耦；列表、追加与字段补齐共享同一个查询生命周期。 */
export function useUnifiedDeviceRows(options: {
  rows: Ref<UnifiedDevice[]>
  prepare: () => Promise<void>
  context: () => QueryContext
  classify: (device: UnifiedDevice) => string
  onRows: (rows: UnifiedDevice[]) => void
  errorMessage: () => string
  total?: Readonly<Ref<number | undefined>>
}) {
  const total = options.total ?? ref<number>(), loading = ref(false), loadingMore = ref(false), hasMore = ref(true), hasLoaded = ref(false)
  const error = ref(''), appendError = ref(''), details = ref<Record<string, DeviceDetailState>>({}), revision = ref(0)
  const runtime = ref<Record<string, DeviceListRuntimeState>>({})
  let generation = 0, nextPage = 0, detailRunning = false, visibleRevision = 0
  let listController: AbortController | undefined
  let cursor: string | undefined
  let pendingDetail: (() => Promise<void>) | undefined, detailController: AbortController | undefined
  const message = (reason: unknown) => reason instanceof Error ? reason.message : options.errorMessage()
  const timestamp = (value?: number | null) => value && Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000 ? value : undefined

  function enrich(data: UnifiedDevice[], context: QueryContext, version: number) {
    const selectedProvider = context.provider
    if (!data.length) return
    const ids = new Set(data.map(row => row.id))
    const window = visibleRevision
    pendingDetail = async () => {
      if (version !== generation || window !== visibleRevision) return
      const controller = detailController = new AbortController(), { signal } = controller
      const current = () => version === generation && window === visibleRevision && !signal.aborted
      if (selectedProvider?.enrich) details.value = { ...details.value, ...Object.fromEntries(data.map(row => [row.id, 'loading' as const])) }
      runtime.value = { ...runtime.value, ...Object.fromEntries(data.map(row => [row.id, { state: 'loading' as const }])) }
      try {
        try {
          const result = await queryRuntimeDevices_api({ pageIndex: 0, pageSize: data.length, withAlarmInfo: false,
            terms: [{ column: 'id', termType: 'in', value: [...ids] }] }, context.baseTerms, signal)
          if (!current()) return
          const byId = new Map(result.data.map(row => [row.id, row]))
          runtime.value = { ...runtime.value, ...Object.fromEntries([...ids].map(id => {
            const row = byId.get(id)
            return [id, row ? { state: 'ready' as const, connectedAt: timestamp(row.connectTime), lastActivityAt: timestamp(row.lastReportTime) } : { state: 'error' as const }]
          })) }
        } catch {
          if (current()) runtime.value = { ...runtime.value, ...Object.fromEntries([...ids].map(id => [id, { state: 'error' as const }])) }
        }
        signal.throwIfAborted()
        if (!current() || !selectedProvider?.enrich) return
        const enriched = await selectedProvider.enrich(data.filter(device => device.category === selectedProvider.id), signal)
        if (!current()) return
        const extras = new Map(enriched.map(row => [row.id, row]))
        options.rows.value = options.rows.value.map(row => ids.has(row.id) ? extras.get(row.id) || row : row)
        details.value = { ...details.value, ...Object.fromEntries(data.map(row => [row.id, 'ready' as const])) }
      } catch {
        if (current()) details.value = { ...details.value, ...Object.fromEntries(data.map(row => [row.id, 'error' as const])) }
      } finally {
        controller.abort()
        if (detailController === controller) detailController = undefined
      }
    }
    if (!detailRunning) void drainDetails()
  }
  async function drainDetails() {
    const owner = generation
    detailRunning = true
    try {
      while (owner === generation && pendingDetail) { const next = pendingDetail; pendingDetail = undefined; await next() }
    } finally { if (owner === generation) detailRunning = false }
  }

  async function batch(page: number, context: QueryContext, after?: string) {
    const result = await queryDeviceRows_api({ pageIndex: page, pageSize: deviceListBatchSize + 1, terms: context.terms,
      context: after ? { deviceDirectoryCursor: after } : undefined,
      sorts: [{ name: 'createTime', order: 'desc' }, { name: 'id', order: 'asc' }] }, context.baseTerms, listController?.signal)
    const data = result.slice(0, deviceListBatchSize).map(row => {
      const device = { ...row, category: '' } as UnifiedDevice
      device.category = options.classify(device)
      return device
    })
    const more = result.length > deviceListBatchSize, next = data.at(-1)?.directoryCursor
    if (more && (!next || next === after)) throw new Error(options.errorMessage())
    return { data, more, cursor: next }
  }

  async function reload(retain = false) {
    listController?.abort(); listController = new AbortController()
    const version = ++generation, pages = retain ? Math.max(1, nextPage) : 1
    detailController?.abort(); pendingDetail = undefined; detailRunning = false; visibleRevision++
    loading.value = true; loadingMore.value = false; error.value = ''; appendError.value = ''
    if (!retain) {
      options.rows.value = []; cursor = undefined; nextPage = 0; hasMore.value = true; hasLoaded.value = false
      details.value = {}; runtime.value = {}; revision.value++
    }
    try {
      await options.prepare()
      if (version !== generation) return
      const context = options.context(), refreshed = new Map<string, UnifiedDevice>()
      let more = true, loadedPages = 0, nextCursor: string | undefined
      for (let page = 0; page < pages && more; page++) {
        const result = await batch(page, context, nextCursor)
        if (version !== generation) return
        result.data.forEach(row => refreshed.set(row.id, row))
        loadedPages = page + 1; nextCursor = result.cursor; more = result.more
      }
      options.rows.value = [...refreshed.values()]; cursor = nextCursor; nextPage = loadedPages; hasMore.value = more
      hasLoaded.value = true; details.value = {}; options.onRows(options.rows.value)
      runtime.value = {}
    } catch (reason) {
      if (version === generation) {
        error.value = message(reason)
        details.value = Object.fromEntries(Object.entries(details.value).map(([id, state]) => [id, state === 'loading' ? 'error' : state]))
        runtime.value = Object.fromEntries(Object.entries(runtime.value).map(([id, entry]) => [id, entry.state === 'loading' ? { state: 'error' } : entry]))
      }
    }
    finally { if (version === generation) loading.value = false }
  }

  async function loadMore() {
    if (loading.value || loadingMore.value || !hasMore.value || error.value) return
    const version = generation, context = options.context(), page = nextPage
    loadingMore.value = true; appendError.value = ''
    try {
      const result = await batch(page, context, cursor)
      if (version !== generation) return
      const seen = new Set(options.rows.value.map(row => row.id)), added = result.data.filter(row => {
        if (seen.has(row.id)) return false
        seen.add(row.id); return true
      })
      options.rows.value = [...options.rows.value, ...added]; cursor = result.cursor; nextPage++
      hasMore.value = result.more
      options.onRows(added)
    } catch (reason) { if (version === generation) appendError.value = message(reason) }
    finally { if (version === generation) loadingMore.value = false }
  }
  function retryDetails(ids: string[]) {
    const wanted = new Set(ids)
    enrich(options.rows.value.filter(row => wanted.has(row.id) && (details.value[row.id] === 'error' || runtime.value[row.id]?.state === 'error')), options.context(), generation)
  }
  let visibleTimer: ReturnType<typeof setTimeout> | undefined, visibleKey = ''
  let hasVisibleWindow = false
  function updateVisible(ids: string[]) {
    const key = ids.join('|')
    if (key !== visibleKey) {
      visibleKey = key; visibleRevision++; detailController?.abort()
      details.value = Object.fromEntries(Object.entries(details.value).filter(([, state]) => state !== 'loading'))
      runtime.value = Object.fromEntries(Object.entries(runtime.value).filter(([, entry]) => entry.state !== 'loading'))
    }
    clearTimeout(visibleTimer)
    const version = generation
    const load = () => {
      if (version !== generation) return
      const wanted = new Set(ids)
      const context = options.context()
      enrich(options.rows.value.filter(row => wanted.has(row.id) && (runtime.value[row.id] == null || context.provider?.enrich && details.value[row.id] == null)), context, version)
    }
    if (!hasVisibleWindow) { hasVisibleWindow = true; load() }
    else visibleTimer = setTimeout(load, 160)
  }
  function snapshot(): DeviceRowsSnapshot {
    return { rows: options.rows.value, nextPage, cursor, hasMore: hasMore.value, details: details.value, runtime: runtime.value }
  }
  function restore(value: DeviceRowsSnapshot) {
    options.rows.value = value.rows; cursor = value.cursor; nextPage = value.nextPage; hasMore.value = value.hasMore
    details.value = value.details; hasLoaded.value = true; error.value = ''; appendError.value = ''; revision.value++
    runtime.value = value.runtime
    options.onRows(value.rows)
  }
  onScopeDispose(() => { generation++; listController?.abort(); detailController?.abort(); pendingDetail = undefined; clearTimeout(visibleTimer) })
  return { total, loading, loadingMore, hasMore, hasLoaded, error, appendError, details, runtime, revision, reload, loadMore, retryDetails, updateVisible, snapshot, restore }
}
