import type { ExtractPropTypes } from 'vue'
import { queryByDevice as queryDeviceAlarmRecord, queryPreHandleHistory } from '@device-manager-ui/api/rule-engine/log'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { useProductStore } from '@device-manager-ui/store/product'
import { useMenuStore } from '@jetlinks-web-core/store'
import { useI18n } from 'vue-i18n'
import { queryLevel } from "@device-manager-ui/api/rule-engine/config"
import { langKey } from "@jetlinks-web-core/utils/consts"
import { ref, computed, onScopeDispose } from 'vue'
import dayjs from 'dayjs'
import { alarmRecordColumns } from './alarmRecordColumns'
import type { DeviceAlarmRecord } from '../../../list/components/device-detail/deviceDetailRecords'
interface AlarmLevel { level: number | string; title?: string; i18nMessages?: Record<string, string> }
interface AlarmAction { key: string; text: string; tooltip: { title: string }; onClick: () => unknown; popConfirm?: { title: string } }

export const DeviceAlarmRecordsProps = {
  type: {
    type: String,
    default: 'device',
  },
} as const
export type DeviceAlarmRecordsProps = ExtractPropTypes<typeof DeviceAlarmRecordsProps>


/** 管理DeviceAlarmRecords的响应式展示状态与交互。 */
export function useDeviceAlarmRecords(props: Readonly<DeviceAlarmRecordsProps>) {
  const {t: $t, locale} = useI18n();
  const device = useInstanceStore()
  const product = useProductStore()
  const menuStory = useMenuStore();
  const current = computed(() => {
    return props.type === 'device' ? device.current : product.current
  })
  const queryAlarmRecord = (params: object) => current.value?.id ? queryDeviceAlarmRecord(params) : Promise.resolve({ success: true, status: 200, result: { data: [], total: 0 } });
  let disposed = false
  onScopeDispose(() => { disposed = true })
  const columns = computed(() => alarmRecordColumns($t, props.type));
  const params = ref<object>({});
  const handleDescription = ref('');
  const deviceAlarm = ref<{ reload: () => void }>();
  const solveVisible = ref(false);
  const solveType = ref('handle');
  const currentAlarm = ref<DeviceAlarmRecord>({});
  const visibleDrawer = ref(false);
  const levelList = ref<AlarmLevel[]>([]);
  const defaultParams = computed(() => {
    return props.type === 'device'
        ? {
          sorts: [{name: 'alarmTime', order: 'desc'}],
          "terms": [
            {
              "terms": [
                {
                  "column": "sourceId",
                  "value": current.value.id,
                  "termType": "eq"
                },
                {
                  "column": "targetType",
                  "value": "device",
                  "termType": "eq"
                }
              ],
              "type": "and"
            }
          ]
        }
        : {
          sorts: [{name: 'alarmTime', order: 'desc'}],

          "terms": [
            {
              "terms": [
                {
                  "column": "sourceId$dev-instance",
                  "value": [
                    {
                      "column": "productId",
                      "value": current.value.id,
                      "termType": "eq"
                    }
                  ]
                },
                {
                  "column": "targetType",
                  "value": "device",
                  "termType": "eq"
                }
              ],
              "type": "and"
            }
          ]
        };
  })
  const handleSearch = (e: object) => {
    params.value = e;
  };
  const getLevelData = (slotProps: { level?: unknown }) => {
    const dt = levelList.value.find(i => i.level === slotProps?.level);
    return dt ? (dt?.i18nMessages?.[locale.value] || dt.title) : $t('comm.table.empty')
  }
  const queryHandle = async (id?: string) => {
    if (!id) return false
    try {
    const res = await queryPreHandleHistory(id, {
      sorts: [{name: 'handleTime', order: 'desc'}],
      terms: [
        {
          columns: 'alarmRecordId',
          termType: 'eq',
          value: id
        }
      ]
    });
    if (res.status === 200 && res.result?.data.length) {
      if (!disposed && currentAlarm.value.id === id) handleDescription.value = res.result.data?.[0]?.description || '';
    }
    return true
    } catch { return false }
  };
  const getActions = (data: DeviceAlarmRecord): AlarmAction[] => {
    if (!data) return [];
    const actions =
        (typeof data.state === 'object' ? data.state.value : data.state) === 'normal'
            ? [
              {
                key: 'view',
                text: $t('Alarm.index.101383-14'),
                tooltip: {
                  title: $t('Alarm.index.101383-14'),
                },
                onClick: async () => {
                  solveType.value = 'view';
                  currentAlarm.value = data;
                  if (await queryHandle(data.id) && !disposed && currentAlarm.value.id === data.id) solveVisible.value = true;
                },
              },
              {
                key: 'log',
                text: $t('Alarm.index.101383-15'),
                tooltip: {
                  title: $t('Alarm.index.101383-15'),
                },
                onClick: () => {
                  visibleDrawer.value = true;
                  currentAlarm.value = data;
                },
              },
            ]
            : [
              {
                key: 'solve',
                text: $t('Alarm.index.101383-16'),
                tooltip: {
                  title: $t('Alarm.index.101383-16'),
                },
                onClick: () => {
                  solveVisible.value = true;
                  solveType.value = 'handle';
                  currentAlarm.value = data;
                },
              },
              {
                key: 'log',
                text: $t('Alarm.index.101383-15'),
                tooltip: {
                  title: $t('Alarm.index.101383-15'),
                },
                onClick: () => {
                  visibleDrawer.value = true;
                  currentAlarm.value = data;
                },
              },
            ];
    return actions;
  };
  const closeSolve = () => {
    solveVisible.value = false;
  };
  const refreshCurrent = async () => {
    if (!currentAlarm.value.id) return
    const id = currentAlarm.value.id
    const res = await queryAlarmRecord({
      terms: [
        {
          column: 'id',
          termType: 'eq',
          value: currentAlarm.value.id,
        },
        // {
        //   column: 'alarmConfigSource',
        //   value: 'device-property-preprocessor',
        //   termType: 'eq',
        // },
      ],
    });
    if (!disposed && currentAlarm.value.id === id && res.success && res.result?.data?.length) {
      currentAlarm.value = res.result.data[0];
    }
  };
  const gotoDevice = (id: string) => {
    menuStory.jumpPage('device/Instance/Detail', {params: {id, tab: 'Running'}});
  };
  const refresh = () => {
    deviceAlarm.value?.reload();
    refreshCurrent();
  };
  const solveRefresh = () => {
    solveVisible.value = false;
    refresh();
  };
  const getLevelList = async () => {
    const resp = await queryLevel()
    if(!disposed && resp.success){
      levelList.value = resp.result?.levels || []
    }
  }
  void getLevelList().catch(() => {})
  return { dayjs, $t, device, product, current, queryAlarmRecord, columns, params, handleDescription, deviceAlarm, solveVisible, solveType, currentAlarm, visibleDrawer, defaultParams, handleSearch, getLevelData, getActions, closeSolve, gotoDevice, refresh, solveRefresh }
}
