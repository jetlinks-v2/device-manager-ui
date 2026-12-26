import { streamBuiltinOptions, hasBuiltinChildren, initializeBuiltinRegions, type BuiltinRegion } from '@device-manager-ui/api/geo/region';
import { onScopeDispose, ref, shallowRef, computed, inject } from 'vue'
import type { InjectionKey, Raw } from 'vue'
import type { useWeatherLocations } from './weather/useWeatherLocations'
import type { GeoLocationQuery } from '@device-manager-ui/api/geo/weather'

export interface RegionForm {
    id?: string
    parentId?: string
    level?: number
    name?: string
    description?: string
    i18nMessages?: Record<string, Record<string, string>>
    code?: string
    features?: unknown
    fullName?: string
    properties: {
        customFullName?: boolean
        type: 'builtin' | 'custom'
        catalogLevel?: number
        partition: 'none' | 'geoJson' | 'manual'
        weatherLocationId?: string
        weatherQuery?: GeoLocationQuery
    }
    sortIndex: number
    geoJson?: Record<string, any>
}

export interface RegionState {
    edit: boolean
    type?: string
    editType: 'add' | 'edit'
    treeMask: boolean
    saveCache?: RegionForm
    builtinDraft?: Pick<RegionForm, 'name' | 'code'> & { level?: number; id?: string }
    weatherLocations?: Raw<ReturnType<typeof useWeatherLocations>>
    prevSelect: { code?: string; node?: Record<string, any> }
    showGeoJson: boolean
    showTool: () => void
    openSave: (geoJson?: Record<string, any>) => void
    openEdit: () => void
    layerSetData: (geoJson?: Record<string, any>, edit?: boolean) => void
    mapInit: () => void
    stateInit: () => void
    mapReadOnly: (geoJson?: Record<string, any>) => void
}

interface CatalogNode extends BuiltinRegion {
    isLeaf?: boolean
    title: string
    children?: CatalogNode[]
}

const pageSize = 100
const searchDelayMs = 250

/** 地区页只缓存已展开的目录。收起选择器取消搜索，关闭编辑器或离开页面释放未完成的请求。 */
export function useArea() {
    const roots = shallowRef<CatalogNode[]>()
    const matches = shallowRef<CatalogNode[]>([])
    const keyword = ref('')
    const loading = ref(false)
    const treeError = shallowRef<unknown>()
    const searchError = shallowRef<unknown>()
    const failure = computed(() => keyword.value ? searchError.value : treeError.value)
    const failed = computed(() => !!failure.value)
    const unsupported = computed(() => {
        const error = failure.value as { status?: number; response?: { status?: number } } | undefined
        return [404, 405].includes(error?.response?.status ?? error?.status ?? 0)
    })
    const initializing = ref(false)
    const page = ref(0)
    const more = ref(false)
    const nodes = computed(() => keyword.value ? matches.value : roots.value || [])
    const indexed = new Map<string, CatalogNode>()
    const pending = new Map<string, Promise<void>>()
    let controller = new AbortController()
    let searchRequest: AbortController | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let retryParent: CatalogNode | undefined
    let disposed = false

    async function options(signal: AbortSignal, pageIndex: number, parentId?: string, text?: string) {
        const rows: CatalogNode[] = []
        await streamBuiltinOptions({ parentId, keyword: text, pageIndex, pageSize }, batch => {
            if (signal.aborted) return
            for (const row of batch) {
                rows.push({ ...row, isLeaf: text ? true : undefined, title: (text && row.fullName || row.name) + ' · ' + row.code })
            }
            // 搜索可分批展示，树分支只在全部页成功后入缓存。
            if (text) matches.value = rows.slice()
        }, signal)
        signal.throwIfAborted()
        return rows
    }

    function loadBuiltin(node?: Pick<CatalogNode, 'id'>): Promise<void> {
        const parent = node && indexed.get(node.id)
        if (parent ? parent.children : roots.value) return Promise.resolve()
        const key = parent?.id ?? ''
        const current = pending.get(key)
        if (current) return current
        const { signal } = controller
        if (!parent) loading.value = true
        treeError.value = undefined
        const task = (async () => {
            try {
                // 只取展开分支。即使某级超过服务端页长，也不截断其余兄弟。
                const children: CatalogNode[] = []
                let index = 0
                while (true) {
                    const rows = await options(signal, index++, parent?.id)
                    if (signal.aborted) return
                    children.push(...rows)
                    if (rows.length < pageSize) break
                }
                children.forEach(child => indexed.set(child.id, child))
                if (parent) {
                    parent.children = children
                    parent.isLeaf = !children.length
                    roots.value = [...(roots.value || [])]
                } else roots.value = children
            } catch (error) {
                if (!signal.aborted) {
                    retryParent = parent
                    treeError.value = error
                }
            } finally {
                if (!signal.aborted) {
                    pending.delete(key)
                    if (!parent && !keyword.value) loading.value = false
                }
            }
        })()
        pending.set(key, task)
        return task
    }

    async function hasChildren(id: string, signal: AbortSignal) {
        const node = indexed.get(id)
        if (node?.isLeaf !== undefined) return !node.isLeaf
        const found = await hasBuiltinChildren(id, signal)
        if (node && !signal.aborted) {
            node.isLeaf = !found
            roots.value = [...(roots.value || [])]
        }
        return found
    }

    function resetSearch(index: number) {
        clearTimeout(timer)
        searchRequest?.abort()
        page.value = index
        matches.value = []
        more.value = false
        loading.value = !!keyword.value || pending.has('')
        searchError.value = undefined
    }

    async function fetchMatches(index: number) {
        const request = new AbortController()
        searchRequest = request
        try {
            const rows = await options(request.signal, index, undefined, keyword.value)
            if (request.signal.aborted) return
            more.value = rows.length === pageSize
        } catch (error) {
            if (!request.signal.aborted) {
                matches.value = []
                searchError.value = error
            }
        } finally {
            if (!request.signal.aborted) loading.value = false
        }
    }

    function searchPage(index: number) {
        resetSearch(index)
        return fetchMatches(index)
    }

    function search(value: string) {
        keyword.value = value.trim()
        resetSearch(0)
        if (keyword.value) timer = setTimeout(() => void fetchMatches(0), searchDelayMs)
    }

    function close() {
        controller.abort()
        pending.clear()
        controller = new AbortController()
        search('')
        treeError.value = undefined
        retryParent = undefined
    }

    async function initializeBuiltin() {
        if (initializing.value) return
        initializing.value = true
        treeError.value = undefined
        try {
            const result = await initializeBuiltinRegions()
            if (!result.success) throw result
            indexed.clear()
            retryParent = undefined
            roots.value = undefined
            if (!disposed) await loadBuiltin()
        } catch (error) {
            if (!disposed) treeError.value = error
        } finally {
            initializing.value = false
        }
    }

    function retry() {
        if (keyword.value) return searchPage(page.value)
        if (roots.value?.length === 0) roots.value = undefined
        return loadBuiltin(retryParent)
    }

    onScopeDispose(() => { disposed = true; close() })
    return { roots, nodes, loading, initializing, failed, unsupported, keyword, page, more,
        loadBuiltin, hasChildren, search, searchPage, retry, initializeBuiltin, close }
}

export const REGION_KEY: InjectionKey<RegionState> = Symbol('region_key')

export const useRegion = () => {
    const state = inject(REGION_KEY)
    if (!state) throw new Error('Region workspace is required')
    return state
}

export const useHistory = () => {
    const history = ref<Array<Record<string, any> | null>>([])

    const addRecord = (record: Record<string, any> | null) => {
        history.value.push(record)
        if (history.value.length > 10) { // 最多记录10条
            history.value = history.value.slice(1)
        }

    }

    /**
     * 撤销
     */
    const revoke = () => {
        if (!hasHistory.value) {
            return
        }

        if (history.value.length) {
            // 删除最后一条
            history.value.pop()
        }

        return getLastHistory()
    }

    const getLastHistory = () => {
        return history.value[history.value.length - 1]
    }

    const hasHistory = computed(() => {
        return history.value.length > 1
    })

    const reset = () => {
        history.value = []
    }

    return {
        revoke,
        getLastHistory,
        addRecord,
        reset,
        hasHistory
    }
}
