import type { IotNetworkCard } from '../iotCardTypes'
import { computed, ref, type ExtractPropTypes, type PropType, type SetupContext } from 'vue'
import {querySyncLog} from "@device-manager-ui/api/iot-card/cardManagement";
import {useI18n} from "vue-i18n";
import dayjs from "dayjs";

export const IotCardSyncRecordsProps = {
  data: {
    type: Object as PropType<IotNetworkCard>,
    default: () => ({})
  }
} as const
export type IotCardSyncRecordsProps = ExtractPropTypes<typeof IotCardSyncRecordsProps>
export type IotCardSyncRecordsEvents = ['close']

/** 管理IotCardSyncRecords的展示状态和业务命令，组件保留布局与事件绑定。 */
export function useIotCardSyncRecords(props: Readonly<IotCardSyncRecordsProps>, emits: SetupContext<IotCardSyncRecordsEvents>['emit']) {
  const {t: $t} = useI18n();
  const columns = computed(() => {
    const flag = props.data.comboType?.value === 'pool'
    const arr = flag ? [
      {
        title: $t('TrafficPoolManagement.Detail.index.390590-43'),
        dataIndex: 'poolResidualFlow',
        key: 'poolResidualFlow',
        ellipsis: true,
        scopedSlots: true,
        width: 120,
        search: {
          type: 'number',
        }
      },
      {
        title: $t('TrafficPoolManagement.Detail.index.390590-42'),
        key: 'poolTotalFlow',
        dataIndex: 'poolTotalFlow',
        ellipsis: true,
        scopedSlots: true,
        search: {
          type: 'number',
        }
      },
    ] : [
      {
        title: $t('Detail.index.427958-12'),
        dataIndex: 'residualFlow',
        key: 'residualFlow',
        ellipsis: true,
        scopedSlots: true,
        width: 120,
        search: {
          type: 'number',
        }
      },
      {
        title: $t('CardManagement.index.427944-12'),
        key: 'totalFlow',
        dataIndex: 'totalFlow',
        ellipsis: true,
        scopedSlots: true,
        search: {
          type: 'number',
        }
      },
    ]
    return [
      {
        title: $t('CardManagement.index.427944-16'),
        dataIndex: 'responseTime',
        key: 'responseTime',
        scopedSlots: true,
        width: 180,
        search: {
          type: 'date'
        }
      },
      {
        title: $t('CardManagement.Sync.427942-4'),
        dataIndex: 'source',
        key: 'source',
        width: 120,
        ellipsis: true,
        scopedSlots: true,
        search: {
          type: 'select',
          options: [
            {
              label: $t('CardManagement.index.427944-82'),
              value: 'manual'
            },
            {
              label: $t('CardManagement.index.427944-83'),
              value: 'auto'
            }
          ]
        }
      },
      {
        title: $t('Detail.index.427958-11'),
        dataIndex: 'usedFlow',
        key: 'usedFlow',
        width: 120,
        ellipsis: true,
        scopedSlots: true,
        search: {
          type: 'number',
        }
      },
      {
        title: $t('CardManagement.Sync.427942-3'),
        dataIndex: 'exceeded',
        key: 'exceeded',
        ellipsis: true,
        scopedSlots: true,
        width: 120,
      },
      ...arr,
      {
        title: $t('CardManagement.Sync.427942-5'),
        dataIndex: 'flowPercentage',
        key: 'flowPercentage',
        ellipsis: true,
        scopedSlots: true,
        width: 100,
      },
    ]
  })
  const params = ref<Record<string, unknown>>({
    "terms": [
      {
        "value": false,
        "termType": "eq",
        "column": "error",
        "terms": [
          {
            "value": props.data?.id,
            "termType": "eq",
            "column": "cardId",
          }
        ]
      }
    ]
  })
  const handleSearch = (e: { terms?: object[] }) => {
    params.value = {
      "terms": [
        {


          "value": false,
          "termType": "eq",
          "column": "error",
          "terms": [
            {
              "value": props.data?.id,
              "termType": "eq",
              "column": "cardId",
              "terms": e.terms || []
            }
          ]
        },
      ]
    }
  }
  return { querySyncLog, dayjs, $t, columns, params, handleSearch }
}
