import { getBuiltinRegionTree, initializeBuiltinRegions } from '@device-manager-ui/api/geo/region';
import { onScopeDispose, ref } from 'vue'
import type { InjectionKey } from 'vue'
import type { GeoLocationQuery } from '@device-manager-ui/api/geo/weather'

export interface RegionForm {
    id?: string
    parentId?: string
    name?: string
    description?: string
    i18nMessages?: Record<string, Record<string, string>>
    code?: string
    features?: unknown
    children: Record<string, any>[]
    properties: {
        type: string
        catalogLevel?: number
        partition: string
        sync: boolean
        syncAll: boolean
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

export const useArea = () => {
    const areaTree = ref<Record<string, any>[]>([])
    const builtinLoading = ref(false)
    const builtinFailed = ref(false)
    const builtinInitializing = ref(false)
    let disposed = false
    const loadBuiltin = async () => {
        if (builtinLoading.value) return
        builtinLoading.value = true
        builtinFailed.value = false
        try {
            const response = await getBuiltinRegionTree({ paging: false, includes: ['id', 'parentId', 'name', 'code', 'level', 'sortIndex'], sorts: [{ name: 'sortIndex', order: 'asc' }] })
            if (disposed) return
            if (!response.success) throw new Error('Built-in regions unavailable')
            areaTree.value = response.result || []
        } catch {
            if (!disposed) builtinFailed.value = true
        } finally {
            if (!disposed) builtinLoading.value = false
        }
    }
    const initializeBuiltin = async () => {
        if (builtinInitializing.value) return
        builtinInitializing.value = true
        builtinFailed.value = false
        try {
            const response = await initializeBuiltinRegions()
            if (!response.success) throw new Error('Built-in initialization failed')
            if (!disposed) await loadBuiltin()
        } catch {
            if (!disposed) builtinFailed.value = true
        } finally {
            if (!disposed) builtinInitializing.value = false
        }
    }
    onScopeDispose(() => { disposed = true })
    return { areaTree, builtinLoading, builtinFailed, builtinInitializing, loadBuiltin, initializeBuiltin }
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
