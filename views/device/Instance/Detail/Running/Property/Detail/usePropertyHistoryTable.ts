import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import { useDiagnosticQuery } from '@jetlinks-web-core/hooks'
import { downloadBlob } from '@jetlinks-web-core/utils'
import { getPropertyData } from '@device-manager-ui/api/instance'
import { useDeviceDetail } from '../useDeviceDetail'
import { propertyHistoryPage, type PropertyHistoryPage, type PropertyHistoryProps, type PropertyHistoryRecord } from './propertyHistoryModel'
const searchTypes: Record<string, string> = { int: 'number', float: 'number', short: 'number', double: 'number', long: 'number', boolean: 'select', enum: 'select', date: 'date' }
const numberTypes = ['int', 'float', 'short', 'double']

/** 属性历史分页保留搜索树与时间范围，表格组件不负责请求和对象 URL 生命周期。 */
export function usePropertyHistoryTable(props: PropertyHistoryProps) {
  const { t } = useI18n(), device = useDeviceDetail(), query = useDiagnosticQuery<PropertyHistoryPage>()
  const dataSource = computed(() => query.data.value || propertyHistoryPage(undefined))
  const current = ref<PropertyHistoryRecord>({}), visible = ref(false), params = ref<Record<string, unknown>>()
  const columns = computed(() => {
    const field = props.data, type = field.valueType?.type || '', byId = device.value.features?.some((item: { id: string }) => item.id === 'propertyQueryById')
    const valueKey = byId ? field.id : numberTypes.includes(type) ? 'numberValue' : 'value'
    return [{ title: t('Log.index.848256-1'), dataIndex: 'timestamp', key: 'timestamp', ellipsis: true, search: { type: 'date' } },
      { title: field.name || '', dataIndex: valueKey, key: valueKey, ellipsis: true, search: { type: searchTypes[type] || 'string',
        options: type === 'boolean' ? [{ label: field.valueType?.trueText, value: field.valueType?.trueValue }, { label: field.valueType?.falseText, value: field.valueType?.falseValue }]
          : field.valueType?.elements?.map((item: { text?: string; value: unknown }) => ({ label: item.text, value: item.value })) } },
      ...(numberTypes.includes(type) ? [{ title: t('Log.index.848256-6'), dataIndex: 'originValue', key: 'originValue', ellipsis: true }] : []),
      ...(type !== 'geoPoint' ? [{ title: t('Product.index.660348-11'), dataIndex: 'action', key: 'action' }] : [])]
  })
  const queryPropertyData = (page: { pageIndex: number; pageSize: number }, terms?: Record<string, unknown>) => {
    const id = device.value.id, propertyId = props.data.id, time = [...props.time]
    if (!id || !propertyId || time.length !== 2) { query.clear(); return }
    return query.run(async () => {
      const response = await getPropertyData(id, propertyId, { ...page, sorts: [{ name: 'timestamp', order: 'desc' }], terms: [{ terms: [{ column: 'timestamp', termType: 'btw', value: time }] }, terms ? { ...terms } : {}] })
      if (response.status !== 200 || response.success === false) throw new Error()
      return propertyHistoryPage(response.result, page.pageIndex, page.pageSize)
    }, true, { isEmpty: value => !value.data.length })
  }
  const reload = () => queryPropertyData({ pageIndex: dataSource.value.pageIndex, pageSize: dataSource.value.pageSize }, params.value)
  const handleSearch = (value: Record<string, unknown>) => { params.value = value; return queryPropertyData({ pageSize: dataSource.value.pageSize, pageIndex: 0 }, value) }
  const onChange = (page: { pageSize?: number; current?: number }) => queryPropertyData({ pageSize: page.pageSize || 12, pageIndex: dataSource.value.pageSize === page.pageSize ? Math.max(0, (page.current || 1) - 1) : 0 }, params.value)
  // 下载工具同步触发点击并回收自己的 Blob URL，不向组件泄漏资源。
  const _download = (record: PropertyHistoryRecord) => downloadBlob(record.value, `${device.value.name}-${props.data.name}${dayjs().format('YYYY-MM-DD-HH-mm-ss')}`, 'txt')
  watch([() => props.data.id, () => props.time, () => device.value.id], () => { visible.value = false; params.value = undefined; void queryPropertyData({ pageSize: 12, pageIndex: 0 }) }, { immediate: true, deep: true })
  let paused = false
  onDeactivated(() => { paused = true })
  onActivated(() => { if (paused) { paused = false; void reload() } })
  return { dataSource, current, visible, columns, currentText: computed(() => String(current.value.formatValue ?? '')),
    currentJson: computed(() => current.value.formatValue === null ? 'null' : ['string', 'number', 'boolean', 'object', 'undefined'].includes(typeof current.value.formatValue) ? current.value.formatValue as string | number | boolean | object | undefined : String(current.value.formatValue)), handleSearch, onChange, _download, reload,
    showLoad: computed(() => props.data.valueType?.type === 'file' && props.data.valueType.bodyType === 'binary'),
    showDetail: (record: PropertyHistoryRecord) => { current.value = record; visible.value = true },
    loading: computed(() => query.state.value.status === 'loading'), error: computed(() => query.state.value.status === 'error' ? t('DeviceDataCapability.error.loadFailed') : '') }
}
