import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import dayjs from 'dayjs'
import { useI18n } from 'vue-i18n'
import { dashboard } from '@device-manager-ui/api/dashboard'
import type { IotCardTrafficPoint, IotCardTrafficSample, IotCardTimeRange } from './iotCardTypes'

/** 流量批量统计和时间区间曲线分别管理代次，卡片切换后拒绝旧运营商数据。 */
export function useIotCardTraffic(cardId: Ref<string | undefined>) {
  const { t: $t } = useI18n()
  const flowData = ref<IotCardTrafficPoint[]>([]), dayOptions = ref<IotCardTrafficPoint[]>([]), monthOptions = ref<IotCardTrafficPoint[]>([]), yearOptions = ref<IotCardTrafficPoint[]>([])
  const dayTotal = ref<number | string>(0), monthTotal = ref<number | string>(0), yearTotal = ref<number | string>(0), trafficFailed = ref(false)
  const quickBtnList = computed(() => [
    { label: $t('IotCard.index.369962-21'), value: 'yesterday' }, { label: $t('IotCard.index.369962-22'), value: 'week' },
    { label: $t('IotCard.index.369962-23'), value: 'month' }, { label: $t('IotCard.index.369962-24'), value: 'year' },
  ])
  let summaryVersion = 0, chartVersion = 0, disposed = false, selectedRange: IotCardTimeRange | undefined
  async function getDataTotal() {
    const id = cardId.value, current = ++summaryVersion
    if (!id) return
    const windows = [
      { group: 'year', from: dayjs().startOf('year').valueOf(), to: dayjs().endOf('year').valueOf(), time: '1M', limit: 12, format: $t('Dashboard.index.537937-12') },
      { group: 'month', from: dayjs().startOf('month').valueOf(), to: dayjs().endOf('month').valueOf(), time: '1d', limit: 31, format: $t('Dashboard.index.537937-11') },
      { group: 'lastDay', from: dayjs().subtract(1, 'day').startOf('day').valueOf(), to: dayjs().subtract(1, 'day').endOf('day').valueOf(), time: '1h', limit: 24, format: $t('Dashboard.index.537937-10') },
    ]
    try {
      const response = await dashboard(windows.map(({ group, ...params }) => ({ dashboard: 'flow', object: 'networkCardFlow', measurement: 'trend', dimension: 'agg', group, params: { ...params, cardId: id } })))
      if (disposed || current !== summaryVersion || id !== cardId.value) return
      if (!response.success) throw new Error('card-flow')
      const samples: IotCardTrafficSample[] = response.result || []
      const points = (group: string) => samples.filter(sample => sample.group === group).map(sample => sample.data).filter(Boolean).reverse()
      dayOptions.value = points('lastDay'); monthOptions.value = points('month'); yearOptions.value = points('year')
      const total = (values: IotCardTrafficPoint[]) => values.reduce((sum, value) => sum + Number(value.value || 0), 0).toFixed(2)
      dayTotal.value = total(dayOptions.value); monthTotal.value = total(monthOptions.value); yearTotal.value = total(yearOptions.value)
    } catch { if (!disposed && current === summaryVersion) trafficFailed.value = true }
  }
  async function getEcharts(data: Partial<IotCardTimeRange>) {
    if (typeof data.start !== 'number' || typeof data.end !== 'number' || typeof data.type !== 'string') return
    selectedRange = { start: data.start, end: data.end, type: data.type }
    const id = cardId.value, current = ++chartVersion
    if (!id) return
    let startTime = data.start, endTime = data.end
    if (data.type !== 'day') { startTime = dayjs(data.start).startOf('day').valueOf(); endTime = dayjs(data.end).startOf('day').valueOf() }
    const span = endTime - startTime, hour = 3600000, day = hour * 24, year = day * 365
    let time = '1h', limit = 24, format = 'M月dd日 HH:mm'
    if (span > day && span < year) { time = '1d'; limit = Math.abs(Math.ceil(span / day)) + 1; format = 'M月dd日' }
    else if (span >= year) { time = '1M'; limit = Math.abs(Math.floor(span / (day * 30))); format = 'yyyy年-M月' }
    try {
      const response = await dashboard({ dashboard: 'flow', object: 'networkCardFlow', measurement: 'trend', dimension: 'agg', params: { time, format, limit, from: data.start, to: data.end, cardId: id } })
      if (disposed || current !== chartVersion || id !== cardId.value) return
      if (!response.success) throw new Error('card-flow-chart')
      const samples: IotCardTrafficSample[] = response.result || []
      flowData.value = samples.map(sample => sample.data).filter(Boolean).reverse()
    } catch { if (!disposed && current === chartVersion) trafficFailed.value = true }
  }
  function retryTraffic() { trafficFailed.value = false; void getDataTotal(); if (selectedRange) void getEcharts(selectedRange) }
  watch(cardId, () => {
    summaryVersion++; chartVersion++; trafficFailed.value = false
    flowData.value = []; dayOptions.value = []; monthOptions.value = []; yearOptions.value = []; dayTotal.value = monthTotal.value = yearTotal.value = 0
    if (cardId.value) retryTraffic()
  })
  onScopeDispose(() => { disposed = true; summaryVersion++; chartVersion++ })
  return { flowData, dayOptions, monthOptions, yearOptions, dayTotal, monthTotal, yearTotal, quickBtnList, getEcharts, trafficFailed, retryTraffic }
}
