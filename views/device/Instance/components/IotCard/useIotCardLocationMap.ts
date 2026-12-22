import { computed, reactive, ref, watch, type PropType, type ExtractPropTypes } from 'vue'
import type { IotCardLocation } from './iotCardTypes'
import markerImg from '@device-manager-ui/assets/iot-card/realtime-positioning/marker.png'
import InfoImg from '@device-manager-ui/assets/iot-card/realtime-positioning/info.png'
import {useI18n} from "vue-i18n";
import dayjs from 'dayjs'
import {useMenuStore} from "@jetlinks-web-core/store";

export const IotCardLocationMapProps = {
  marks: {
    type: Array as PropType<IotCardLocation[]>,
    default: () => []
  },
  isShow: {
    type: Boolean,
    default: false
  }
} as const
export type IotCardLocationMapProps = ExtractPropTypes<typeof IotCardLocationMapProps>


/** 管理IotCardLocationMap的展示状态和业务命令，组件保留布局与事件绑定。 */
export function useIotCardLocationMap(props: Readonly<IotCardLocationMapProps>) {
  const {t: $t} = useI18n();
  interface MapPoint extends IotCardLocation { lnglat: [number, number]; label?: string }
  const markerPoints = ref<MapPoint[]>([])
  const windowPosition = ref<Partial<MapPoint>>({})
  const center = ref<[number, number]>();
  const visible = ref(props.isShow)
  const history = reactive<{ visible: boolean; data: Partial<IotCardLocation> }>({
    visible: false,
    data: {}
  })
  const menuStore = useMenuStore()
  let map: unknown;
  const clickMarker = (item: MapPoint) => {
    visible.value = true
    windowPosition.value = item
    center.value =  item.lnglat
  }
  const onMapInit = (instance: unknown) => {
    if (!map) {
      map = instance
    }
  }
  const onClick = (id?: string) => {
    if(props.isShow){
      return
    }
    if(id){
      menuStore.jumpPage('iot-card/CardManagement/Detail', {
        params: {id}
      })
    }
  }
  const onDeviceClick = (id?: string) => {
    if(id){
      menuStore.jumpPage('device/Instance/Detail', {
        params: {id}
      })
    }
  }
  const onHistory = (dt: Partial<MapPoint>) => {
    history.visible = true
    history.data = dt
  }
  const onRefresh = () => {
    visible.value = false
    windowPosition.value = {}
  }
  watch(() => props.marks, (val) => {
    markerPoints.value = val.map((item): MapPoint => {
      return {
        ...item,
        lnglat: [item.longitude, item.latitude],
        label: item.iccId
      }
    })
    if (!markerPoints.value.length) { visible.value = false; windowPosition.value = {} }
    if(markerPoints.value[0]?.lnglat){
      center.value =  markerPoints.value[0].lnglat
      if(props.isShow){
        visible.value = true
        windowPosition.value = markerPoints.value[0]
      }
    }
  }, {
    immediate: true,
    deep: true
  })
  return { markerImg, InfoImg, dayjs, $t, markerPoints, windowPosition, center, visible, history, map, clickMarker, onMapInit, onClick, onDeviceClick, onHistory, onRefresh }
}
