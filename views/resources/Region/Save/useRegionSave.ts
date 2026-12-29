import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { cloneDeep, omit } from 'lodash-es'
import type { FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { i18nText } from '@jetlinks-web-core/components'
import { importBuiltinRegion, updateRegion, type BuiltinRegion, type RegionDirectoryRow } from '@device-manager-ui/api/geo/region'
import { useRegion, type RegionForm, type useArea } from '../hooks'
import { legacyCatalogLevel } from '../util'
import { useWeatherLocations } from '../weather/useWeatherLocations'

export interface DirectoryNode extends RegionDirectoryRow {
  children?: DirectoryNode[]
}

interface ParentOption {
  value: string
  title: string
  disabled: boolean
  children?: ParentOption[]
}

interface EditorProps {
  detailLoading: boolean
  detailFailed: boolean
  canSave: boolean
  data: Partial<RegionForm> & { state?: RegionDirectoryRow['state'] }
  treeData: DirectoryNode[]
  builtin: Pick<ReturnType<typeof useArea>, 'hasChildren'>
  mode: 'add' | 'edit'
}

/** 每次开窗独立持有草稿，地图往返恢复草稿。导入范围仅在这次提交生效。 */
export function useRegionSave(props: EditorProps, emit: (event: 'close' | 'save') => void) {
  let disposed = false
  onScopeDispose(() => { disposed = true })
  const { t, locale } = useI18n()
  const regionState = useRegion()
  const weatherLocations = regionState.weatherLocations ?? useWeatherLocations()
  const changingSource = ref(false)
  const weatherOpen = ref(false)
  const parentOpen = ref(false)
  const loading = ref(false)
  const saveError = ref<string>()
  const geoJsonVisible = ref(false)
  const formRef = ref<FormInstance>()
  const scope = ref<'none' | 'direct' | 'all'>('none')
  const modelRef = reactive<RegionForm>({
    sortIndex: 1,
    properties: { type: 'builtin', partition: 'none' },
  })
  const isBuiltin = computed(() => modelRef.properties.type === 'builtin')
  let builtin: NonNullable<typeof regionState.builtinDraft> = {}
  let customCode: string | undefined
  const builtinName = ref<string>()
  const selectedId = ref<string>()
  let initialFullName = ''

  // 详情就绪后再初始化草稿，避免用树节点摘要覆盖完整配置。
  watch(() => props.detailLoading || props.detailFailed ? undefined : props.data, original => {
    if (!original) return
    const draft = regionState.saveCache || original
    changingSource.value = props.mode === 'add' || !!regionState.saveCache || !draft.code
    initialFullName = original.properties?.customFullName === false ? '' : original.fullName ?? ''
    Object.assign(modelRef, cloneDeep(omit(draft, ['children', 'state', 'properties'])), {
      fullName: regionState.saveCache ? draft.fullName : initialFullName,
      sortIndex: draft.sortIndex ?? 1,
      properties: {
        type: 'builtin',
        partition: 'none',
        ...cloneDeep(omit(draft.properties || {}, ['sync', 'syncAll'])),
      },
    })
    builtin = regionState.builtinDraft || (isBuiltin.value
      ? { code: modelRef.code, name: modelRef.name, level: modelRef.properties.catalogLevel }
      : {})
    customCode = isBuiltin.value ? undefined : modelRef.code
    builtinName.value = builtin.name
    selectedId.value = builtin.id
    regionState.saveCache = undefined
    regionState.builtinDraft = undefined
  }, { immediate: true })
  const canCheckChildren = computed(() => isBuiltin.value && !!modelRef.code && props.data.state?.value !== 'disabled')
  const hasChildren = ref(true)
  const canImport = computed(() => canCheckChildren.value && hasChildren.value)

  // 普通编辑沿用当前区划，不查内置目录。只有显式选中候选后才检查下级。
  watch(() => canCheckChildren.value && selectedId.value, async (id, _, onCleanup) => {
    hasChildren.value = !id
    if (!id) return
    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())
    try {
      const found = await props.builtin.hasChildren(id, signal)
      if (!signal.aborted) hasChildren.value = found
    } catch {
      // 查询失败时保留手动选择范围的能力，导入仍由服务端校验。
      if (!signal.aborted) hasChildren.value = true
    }
  }, { immediate: true })

  // 只在选择上级时生成候选，收起时只取当前上级的名称。
  const parent = computed(() => {
    const find = (rows: DirectoryNode[]): DirectoryNode | undefined => {
      for (const row of rows) {
        if (row.id === modelRef.parentId) return row
        const child = row.children && find(row.children)
        if (child) return child
      }
    }
    return modelRef.parentId ? find(props.treeData) : undefined
  })
  const displayName = (row: DirectoryNode) => i18nText(row.name, row.i18nMessages?.name, locale.value)
  const parentRestricted = computed(() => !!modelRef.parentId && !parent.value)
  const parentValue = computed(() => modelRef.parentId ? {
    value: modelRef.parentId,
    label: parent.value ? displayName(parent.value) : t('Region.edit.parentRestricted'),
  } : undefined)
  const areaList = computed(() => {
    const project = (rows: DirectoryNode[]): ParentOption[] => rows
      .filter(row => row.id !== modelRef.id)
      .map(row => ({
        value: row.id,
        title: displayName(row),
        disabled: row.state?.value === 'disabled',
        children: row.children?.length ? project(row.children) : undefined,
      }))
    return project(props.treeData)
  })
  function changeParent(value?: { value: string }) {
    if (parentRestricted.value) return
    modelRef.parentId = value?.value
    const original = props.data
    const siblings = value ? parent.value?.children : props.treeData
    modelRef.sortIndex = modelRef.parentId === original.parentId && original.sortIndex != null
      ? original.sortIndex
      : (siblings || []).reduce((max, row) => Math.max(max, row.sortIndex ?? 0), 0) + 1
  }

  function changeSource(type: RegionForm['properties']['type']) {
    if (modelRef.properties.type === type) return
    if (isBuiltin.value) {
      builtin = { code: modelRef.code, name: builtinName.value, level: modelRef.properties.catalogLevel, id: selectedId.value }
      modelRef.code = customCode
    } else {
      customCode = modelRef.code
      modelRef.code = builtin.code
      modelRef.properties.catalogLevel = builtin.level
    }
    modelRef.properties.type = type
    scope.value = 'none'
    formRef.value?.clearValidate('code')
  }

  function selectBuiltin(row: BuiltinRegion) {
    const filledName = !modelRef.name || modelRef.name === builtinName.value
    if (filledName) modelRef.name = row.name
    selectedId.value = row.id
    builtinName.value = row.name
    modelRef.code = row.code
    modelRef.properties.catalogLevel = row.level
    scope.value = 'none'
    formRef.value?.clearValidate(filledName && modelRef.name ? ['code', 'name'] : ['code'])
  }

  const weatherSummary = computed(() => {
    const { weatherQuery, weatherLocationId } = modelRef.properties
    if (weatherQuery) return [weatherQuery.longitude, weatherQuery.latitude].join(', ')
    if (weatherLocationId) return weatherLocations.locations.value.find(row => row.id === weatherLocationId)?.name || weatherLocationId
    return t(weatherLocations.nameQueryEnabled.value ? 'Region.edit.autoWeather' : 'Region.edit.unset')
  })

  function handleCancel() {
    if (loading.value) return
    regionState.showGeoJson = true
    emit('close')
  }

  function showEditMap() {
    regionState.treeMask = true
    regionState.saveCache = modelRef
    regionState.builtinDraft = builtin
    regionState.showTool()
    regionState.showGeoJson = false
    if (modelRef.geoJson) regionState.layerSetData(modelRef.geoJson)
    else regionState.type = undefined
    regionState.editType = props.mode
    emit('close')
  }

  function updateGeoJson(json?: Record<string, unknown>) {
    modelRef.geoJson = json
    geoJsonVisible.value = false
  }

  function payload() {
    const original = props.data
    const data = omit(modelRef, ['features'])
    data.parentId = modelRef.parentId || ''
    // 未编辑时不回传旧值。空字符串明确要求恢复自动生成。
    if ((data.fullName ?? '') === initialFullName) delete data.fullName
    else data.fullName = data.fullName?.trim() ?? ''
    data.properties = omit(modelRef.properties, ['customFullName'])
    if (data.fullName) data.properties.customFullName = true
    if (isBuiltin.value) {
      data.properties.partition = 'none'
      // 旧地区按项目层级加一解析边界。移动前固定原目录层级，避免边界随上级变化。
      if (original.id && original.code === data.code && original.level != null
        && (original.properties?.type ?? 'builtin') === 'builtin') {
        data.properties.catalogLevel ??= legacyCatalogLevel(original.level)
      }
    } else delete data.properties.catalogLevel
    // PATCH 忽略缺省字段。显式移除原边界时提交空集合，避免继续遮蔽新选的内置边界。
    const unchangedSource = (original.properties?.type ?? 'builtin') === data.properties.type
      && original.code === data.code && (original.properties?.partition ?? 'none') === data.properties.partition
    if (isBuiltin.value || data.properties.partition === 'none') {
      data.geoJson = unchangedSource ? original.geoJson : undefined
    }
    if (original.geoJson && !data.geoJson) data.geoJson = { type: 'FeatureCollection', features: [] }
    return data
  }

  async function handleSave() {
    if (loading.value || !formRef.value || props.detailLoading || props.detailFailed) return
    loading.value = true
    saveError.value = undefined
    try {
      try {
        await formRef.value.validate()
      } catch {
        if (modelRef.properties.weatherQuery) weatherOpen.value = true
        return
      }
      if (disposed) return
      if (props.canSave === false) {
        saveError.value = t('Region.edit.permissionDenied')
        return
      }
      const data = payload()
      const response = canImport.value && scope.value !== 'none'
        ? await importBuiltinRegion(data, scope.value === 'all')
        : await updateRegion(data, { hiddenError: true })
      if (disposed) return
      if (response.status !== 200 || response.success === false) throw response
      regionState.showGeoJson = true
      regionState.stateInit()
      onlyMessage(t('Save.index.968210-20'))
      emit('save')
    } catch (error) {
      const failure = error as { status?: number; message?: string; response?: { status?: number; data?: { message?: string } } }
      const status = failure?.response?.status ?? failure?.status
      const message = failure?.response?.data?.message ?? failure?.message
      if (status === 403) saveError.value = t('Region.edit.permissionDenied')
      else if ((status === 400 || status === 409) && message) saveError.value = message
      else saveError.value = t('Region.edit.saveFailed')
    } finally {
      loading.value = false
    }
  }

  return { areaList, parentOpen, parentRestricted, parentValue, changeParent, loading, saveError, geoJsonVisible, formRef, modelRef,
    updateGeoJson, handleCancel, changeSource, isBuiltin, changingSource, builtinName, scope, selectBuiltin,
    showEditMap, handleSave, weatherLocations, weatherSummary, weatherOpen, canImport }
}
