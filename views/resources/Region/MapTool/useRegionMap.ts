import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { randomNumber, onlyMessage } from '@jetlinks-web-core/utils'
import { useHistory, useRegion } from '../hooks'
import { MAP_TOOL } from '../util'
import { regionRectangleBounds } from './regionGeoJson'

export function useRegionMap() {
  const { t: $t } = useI18n();
  const regionState = useRegion()
  const { revoke, addRecord, reset, hasHistory } = useHistory()

  const toolType = ref<string>()
  const showTool = ref(false)
  const showToolDom = ref(false)
  const adbode = ref<string>()
  const pathData = ref<any>()
  const isEdit = ref(false)
  const layerId = ref<string | number>('layer')
  const mapRef = ref<{ setBounds: (bounds: unknown) => void }>()

  const toolDrawCache = ref<Record<string, any>>()

  const showPolygon = computed(() => {
    return regionState.type === MAP_TOOL.polygon
  })

  const showRectangle = computed(() => {
    return regionState.type === MAP_TOOL.rectangle
  })

  const showCircle = computed(() => {
    return regionState.type === MAP_TOOL.circle
  })

  const showDistrict = computed(() => {
    return regionState.type === MAP_TOOL.district
  })

  const showGeoJson = computed(() => {
    return regionState.type === MAP_TOOL.geoJson
  })

  const toolDraw = (e: unknown) => {
    const type = toolType.value
    regionState.type = type
    isEdit.value = true
    pathData.value = e

    handleGeoJson(type, e)

    showTool.value = false
    toolType.value = undefined

    if (!hasHistory.value) {
      addRecord(null)
    }
    addRecord({
      isEdit: isEdit.value,
      pathData: e,
      toolType: type,
      id: randomNumber()
    })
  }


  const dragend = (e: any) => {
    let paths = []
    if (e.getPath) {
      paths = e.getPath()
    } else if(e.target?.getPath){
      paths = e.target.getPath()
    }
    recordEdit(paths)
  }

  const recordEdit = (paths: unknown) => {
    addRecord({
      isEdit: isEdit.value,
      pathData: paths,
      toolType: regionState.type,
      id: randomNumber()
    })
    handleGeoJson(regionState.type, paths)
  }


  const handleGeoJson = (type: string | undefined, data: unknown) => {
    let coordinates = type === MAP_TOOL.polygon ? [data] : data
    if (type === MAP_TOOL.rectangle) {
      const bounds = regionRectangleBounds(data)
      if (!bounds) {
        toolDrawCache.value = undefined
        return
      }
      const [[west, south], [east, north]] = bounds
      coordinates = [[[west, south], [east, south], [east, north], [west, north], [west, south]]]
    }
    toolDrawCache.value = {
      type: 'FeatureCollection',
      toolType: type,
      features: [{
        type: 'Feature',
        properties: { type },
        geometry: { type: 'Polygon', coordinates }
      }]
    }
  }

  const changeToolType = (type: string) => {
    showTool.value = true
    toolType.value = type
    isEdit.value = false
    regionState.type = undefined
  }

  const showToolFn = (geoJson?: Record<string, any>) => {
    toolDrawCache.value = geoJson
    const feature = geoJson?.features?.[0]
    const coordinates = feature?.geometry?.coordinates
    if (feature?.properties?.type === MAP_TOOL.rectangle && coordinates?.length === 2) {
      handleGeoJson(MAP_TOOL.rectangle, coordinates)
    }
    showToolDom.value = true
  }

  const toolSave = () => {
    if (toolDrawCache.value) {
      regionState.openSave(toolDrawCache.value)
    } else {
      onlyMessage($t('MapTool.map.633284-6'),'warning')
    }
  }

  const toolClose = () => { // 取消操作
    showTool.value = false
    toolType.value = undefined
    regionState.openSave()
  }

  const showDistrictFn = (code: any) => {
    adbode.value = code.toString().padEnd(6, '0')
  }

  const showGeoJsonFn = (geoJson: any) => {
    pathData.value = regionState.type === MAP_TOOL.rectangle && Array.isArray(geoJson)
      ? regionRectangleBounds(geoJson)
      : geoJson

    addRecord({
      isEdit: true,
      pathData: pathData.value,
      toolType: regionState.type,
      id: randomNumber()
    })
  }

  const openEdit = () => {
    isEdit.value = true
    layerId.value = randomNumber()
  }

  const onDelete = () => {
    isEdit.value = false
    regionState.type = undefined
    toolType.value = undefined
    pathData.value = undefined
    toolDrawCache.value = undefined

    addRecord({
      isEdit: false,
      pathData: [],
      toolType: '',
      id: randomNumber()
    })
  }

  const readOnly = () => {
    isEdit.value = false
    showToolDom.value = false
  }

  const onRevoke = () => {
    if (!hasHistory.value) return
    const item = revoke()
    if (regionState.type === MAP_TOOL.rectangle || item?.toolType === MAP_TOOL.rectangle) {
      if (item?.toolType) handleGeoJson(item.toolType, item.pathData)
      else toolDrawCache.value = undefined
    }

    isEdit.value = item?.isEdit || false
    pathData.value = item?.pathData || []
    regionState.type = item?.toolType
    layerId.value = item?.id || randomNumber()
  }

  const initState = () => {
    isEdit.value = false
    showTool.value = false
    showToolDom.value = false
    adbode.value = undefined
    toolType.value = undefined
    pathData.value = undefined
  }

  const polygonInit = (e: any) => {
    const bounds = e.getBounds()
    mapRef.value?.setBounds(bounds)
  }

  const init = () => {
    initState()
    reset()
  }
  const mapActions = {
  showTool: showToolFn,
  showDistrict: showDistrictFn,
  showGeoJson: showGeoJsonFn,
  openEdit: openEdit,
  init: init,
  readOnly: readOnly,
}
  return { mapRef, showPolygon, pathData, isEdit, layerId, dragend, updateRectangle: recordEdit, polygonInit, showCircle, showRectangle, showDistrict, adbode, showGeoJson, showTool, toolType, toolDraw, showToolDom, toolSave, toolClose, changeToolType, hasHistory, onRevoke, onDelete, mapActions }
}
