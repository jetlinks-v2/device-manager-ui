import { computed, reactive, ref } from 'vue'
import { cloneDeep, omit } from 'lodash-es'
import type { FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { i18nText } from '@jetlinks-web-core/components'
import { importBuiltinRegion, updateRegion, type BuiltinRegion, type RegionDirectoryRow } from '@device-manager-ui/api/geo/region'
import { useRegion, type RegionForm } from '../hooks'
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
  data: Partial<RegionForm> & { state?: RegionDirectoryRow['state'] }
  treeData: DirectoryNode[]
  mode: 'add' | 'edit'
}

/** 每次开窗独立持有草稿，地图往返恢复草稿。导入范围仅在这次提交生效。 */
export function useRegionSave(props: EditorProps, emit: (event: 'close' | 'save') => void) {
  const { t, locale } = useI18n()
  const regionState = useRegion()
  const weatherLocations = regionState.weatherLocations ?? useWeatherLocations()
  const original = props.data
  const draft = regionState.saveCache || original
  const changingSource = ref(props.mode === 'add' || !!regionState.saveCache || !draft.code)
  const weatherOpen = ref(false)
  const parentOpen = ref(false)
  const loading = ref(false)
  const failed = ref(false)
  const geoJsonVisible = ref(false)
  const formRef = ref<FormInstance>()
  const scope = ref<'none' | 'direct' | 'all'>('none')
  const modelRef = reactive<RegionForm>({
    ...cloneDeep(omit(draft, ['children', 'state', 'properties'])),
    sortIndex: draft.sortIndex ?? 1,
    properties: {
      type: 'builtin',
      partition: 'none',
      ...cloneDeep(omit(draft.properties || {}, ['sync', 'syncAll'])),
    },
  })
  const isBuiltin = computed(() => modelRef.properties.type === 'builtin')
  let builtin: NonNullable<typeof regionState.builtinDraft> = regionState.builtinDraft || (isBuiltin.value
    ? { code: modelRef.code, name: modelRef.name, level: modelRef.properties.catalogLevel }
    : {})
  let customCode = isBuiltin.value ? undefined : modelRef.code
  const builtinName = ref(builtin.name)
  const leaf = ref(builtin.leaf)
  const canImport = computed(() => isBuiltin.value && !!modelRef.code && !leaf.value && original.state?.value !== 'disabled')
  regionState.saveCache = undefined
  regionState.builtinDraft = undefined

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
  const parentValue = computed(() => modelRef.parentId ? {
    value: modelRef.parentId,
    label: parent.value ? displayName(parent.value) : original.parentFullName || modelRef.parentId,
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
    modelRef.parentId = value?.value
    const siblings = value ? parent.value?.children : props.treeData
    modelRef.sortIndex = modelRef.parentId === original.parentId && original.sortIndex != null
      ? original.sortIndex
      : (siblings || []).reduce((max, row) => Math.max(max, row.sortIndex ?? 0), 0) + 1
  }

  function changeSource(type: 'custom' | 'builtin') {
    if (modelRef.properties.type === type) return
    if (isBuiltin.value) {
      builtin = { code: modelRef.code, name: builtinName.value, level: modelRef.properties.catalogLevel, leaf: leaf.value }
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
    if (!modelRef.name || modelRef.name === builtinName.value) modelRef.name = row.name
    leaf.value = row.leaf
    builtinName.value = row.name
    modelRef.code = row.code
    modelRef.properties.catalogLevel = row.level
    scope.value = 'none'
    formRef.value?.clearValidate('code')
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
    const data = omit(modelRef, ['parentFullName', 'features'])
    data.parentId = modelRef.parentId || ''
    const changed = original.name !== data.name || (original.parentId || '') !== data.parentId
    const prefix = parent.value?.fullName ?? parent.value?.name ?? (data.parentId ? original.parentFullName : '')
    data.fullName = !changed && original.fullName ? original.fullName : (prefix || '') + data.name
    data.properties = { ...modelRef.properties }
    if (isBuiltin.value) {
      data.properties.partition = 'none'
      // 旧地区按项目层级加一解析边界。移动前固定原目录层级，避免边界随上级变化。
      if (original.id && original.code === data.code && original.level != null
        && (original.properties?.type ?? 'builtin') === 'builtin') {
        data.properties.catalogLevel ??= original.level + 1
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
    if (loading.value || !formRef.value) return
    loading.value = true
    failed.value = false
    try {
      try {
        await formRef.value.validate()
      } catch {
        if (modelRef.properties.weatherQuery) weatherOpen.value = true
        return
      }
      const data = payload()
      const response = canImport.value && scope.value !== 'none'
        ? await importBuiltinRegion(data, scope.value === 'all')
        : await updateRegion(data)
      if (response.status !== 200 || response.success === false) throw new Error('Region save failed')
      regionState.showGeoJson = true
      regionState.stateInit()
      onlyMessage(t('Save.index.968210-20'))
      emit('save')
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  return { areaList, parentOpen, parentValue, changeParent, loading, failed, geoJsonVisible, formRef, modelRef,
    updateGeoJson, handleCancel, changeSource, isBuiltin, changingSource, builtinName, scope, selectBuiltin,
    showEditMap, handleSave, weatherLocations, weatherSummary, weatherOpen, canImport }
}
