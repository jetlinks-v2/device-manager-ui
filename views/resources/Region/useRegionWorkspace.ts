import { computed, provide, reactive, ref, watch, markRaw } from 'vue'
import { useI18n } from 'vue-i18n'
import { REGION_KEY, type RegionState } from './hooks'
import { i18nText } from '@jetlinks-web-core/components'
import { useWeatherLocations } from './weather/useWeatherLocations'
import { MAP_TOOL } from './util'
import type RegionMap from './MapTool/map.vue'
import type LeftTree from './LeftTree/index.vue'
import type { MapArea } from '@device-manager-ui/api/geo/map'

export function useRegionWorkspace() {
  const selectCode = ref('')
  const selectedArea = ref<MapArea & { weatherLocationId?: string; weatherConfigKey?: string }>()
  const activeTab = ref('map')
  const detailLoading = ref(false)
  const weatherVisited = ref(false)
  watch(activeTab, value => { if (value === 'weather') weatherVisited.value = true })
  const { t, locale } = useI18n()
  const weatherLocations = useWeatherLocations()
  const selectedAreaName = computed(() => i18nText(selectedArea.value?.name, selectedArea.value?.i18nMessages?.name, locale.value))
  watch(weatherLocations.available, available => { if (!available && activeTab.value === 'weather') activeTab.value = 'map' })
  const tabs = computed(() => [
    { key: 'map', label: t('Region.weather.map'), icon: 'EnvironmentOutlined' },
    ...(weatherLocations.available.value ? [{ key: 'weather', label: t('Region.weather.tab'), icon: 'CloudOutlined' }] : []),
  ])
  const mapRef = ref<InstanceType<typeof RegionMap>>()
  const treeRef = ref<InstanceType<typeof LeftTree>>()

  const regionState = reactive<RegionState>({
    showTool: showTool,
    openSave: openSave,
    openEdit: openEdit,
    layerSetData: layerSetData,
    mapInit: mapInit,
    edit: false,
    editType: 'add',
    weatherLocations: markRaw(weatherLocations),
    treeMask: false,
    saveCache: undefined,
    stateInit: stateInit,
    mapReadOnly: mapReadOnly,
    prevSelect: {},
    showGeoJson: true
  })

  provide(REGION_KEY, regionState)

  const onSelect = (code?: string, node?: Record<string, any>) => {
    if (!node) {
      selectedArea.value = undefined
      selectCode.value = ''
      regionState.prevSelect = {}
      mapInit()
      return
    }
    selectedArea.value = { id: node.id, parentId: node.parentId, level: node.level, catalogLevel: node.properties?.catalogLevel, code: node.code, name: node.name, state: node.state, geoJson: node.geoJson, builtin: (node.properties?.type ?? 'builtin') === 'builtin', i18nMessages: node.i18nMessages, weatherLocationId: node.properties?.weatherLocationId,
      weatherConfigKey: JSON.stringify([node.properties?.weatherLocationId, node.properties?.weatherQuery]) }
    selectCode.value = code || ''

    if (node.properties?.partition === 'geoJson') {
      mapRef.value?.showGeoJson(node.geoJson)
      regionState.type = MAP_TOOL.geoJson
    } else if(node.properties?.partition === 'manual') {
      layerSetData(node.geoJson, false)
      } else {
      mapRef.value?.showDistrict(code)
      regionState.type = MAP_TOOL.district
    }

    regionState.prevSelect = {
      code, node
    }
  }

  const close = () => {
    if (regionState.prevSelect.code && regionState.prevSelect.node && regionState.showGeoJson) {
      onSelect(regionState.prevSelect.code, regionState.prevSelect.node)
    }
  }

  function stateInit() {
    regionState.edit = false
    regionState.treeMask = false
    regionState.saveCache = undefined
    regionState.builtinDraft = undefined
    regionState.type = undefined
    regionState.editType = 'add'
    mapInit()
  }

  function openSave(geoJson?: Record<string, any>){
    treeRef.value?.openSave(geoJson)
  }

  function showTool() {
    activeTab.value = 'map'
    mapRef.value?.showTool(regionState.saveCache?.geoJson)
  }

  function mapReadOnly(geoJson?: Record<string, any>) {
    layerSetData(geoJson, false)
    mapRef.value?.readOnly()
  }

  function openEdit() {
    mapRef.value?.openEdit()
  }

  function layerSetData(geoJson?: Record<string, any>, edit = true) {
    regionState.type = geoJson?.features?.[0]?.properties?.type

    mapRef.value?.showGeoJson(geoJson?.features?.[0]?.geometry?.coordinates)
    if (edit) {
      mapRef.value?.openEdit()
    }
  }

  function mapInit() {
    mapRef.value?.init()
  }
  return { selectCode, selectedArea, selectedAreaName, detailLoading, activeTab, weatherVisited, tabs, mapRef, treeRef, regionState, onSelect, close,
    environmentProducts: weatherLocations.products, weatherProducts: weatherLocations.weatherProducts, weatherLocationOptions: weatherLocations.locations,
    coordinateQueryEnabled: weatherLocations.coordinateQueryEnabled, nameQueryEnabled: weatherLocations.nameQueryEnabled }
}
