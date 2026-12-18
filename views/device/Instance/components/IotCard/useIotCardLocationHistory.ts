import type { IotCardLocation } from './iotCardTypes'
import { computed, ref, type ExtractPropTypes, type PropType, type SetupContext } from 'vue'
import {useI18n} from "vue-i18n";
import {queryPositionRecord} from "@device-manager-ui/api/iot-card/realtimePositioning";
import dayjs from 'dayjs'
import {useMenuStore} from "@jetlinks-web-core/store";

export const IotCardLocationHistoryProps = {
  data: {
    type: Object as PropType<Partial<IotCardLocation>>,
    default: () => ({})
  }
} as const
export type IotCardLocationHistoryProps = ExtractPropTypes<typeof IotCardLocationHistoryProps>
export type IotCardLocationHistoryEvents = ['close']

/** 管理IotCardLocationHistory的展示状态和业务命令，组件保留布局与事件绑定。 */
export function useIotCardLocationHistory(props: Readonly<IotCardLocationHistoryProps>, emits: SetupContext<IotCardLocationHistoryEvents>['emit']) {
  const {t: $t} = useI18n();
  const params = ref({})
  const menuStore = useMenuStore()
  const columns = [
    {
      title: $t('RealtimePositioning.index.390590-6'),
      dataIndex: 'locationTime',
      key: 'locationTime',
      search: {
        type: 'date',
      },
    },
  ]
  const handleSearch = (e: { terms?: object[] }) => {
    params.value = e
  }
  const onClick = (id?: string) => {
    if (id) {
      menuStore.jumpPage('iot-card/CardManagement/Detail', {
        params: {id}
      })
    }
  }
  const onDeviceClick = (id?: string) => {
    if (id) {
      menuStore.jumpPage('device/Instance/Detail', {
        params: {id}
      })
    }
  }
  return { queryPositionRecord, dayjs, $t, params, columns, handleSearch, onClick, onDeviceClick }
}
