import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useProductStore } from '../../../../../store/product'
import { queryProductThresholdPage } from '../../../../../api/instance'
import { normalizeThreshold, thresholdRangeText as thresholdText, type ThresholdDefinition, type ThresholdProperty } from './productThreshold'

/** 历史阈值入口仍使用产品范围接口，表格统一持有分页和请求 loading。 */
export function useProductThresholdList() {
  const { t: $t } = useI18n()
  const productStore = useProductStore()
  const tableRef = ref<{ reload: () => void }>()
  const propertyMap = computed<Map<string, ThresholdProperty>>(() => {
    try {
      const metadata: { properties?: ThresholdProperty[] } = JSON.parse(productStore.current?.metadata || '{}')
      return new Map((metadata.properties || []).map(item => [item.id, item]))
    } catch { return new Map() }
  })
  const columns = computed(() => [
    { title: 'ID', dataIndex: 'propertyId', key: 'propertyId' },
    { title: $t('Threshold.index.000001-8'), dataIndex: 'propertyName', key: 'propertyName' },
    { title: $t('Properties.OtherSetting.237457-13'), dataIndex: 'mode', key: 'mode' },
  ])
  const modeOptions = computed(() => [
    { label: $t('Properties.OtherSetting.237457-14'), value: 'ignore' },
    { label: $t('Properties.OtherSetting.237457-15'), value: 'device-record' },
    { label: $t('Properties.OtherSetting.237457-16'), value: 'device-alarm' },
    { label: $t('Properties.OtherSetting.237457-33'), value: 'record-alarm' },
  ])
  async function queryThresholdList(params: Record<string, unknown>) {
    if (!productStore.current?.id) return { status: 200, result: { data: [], total: 0, pageIndex: params.pageIndex || 0, pageSize: params.pageSize || 12 } }
    const response = await queryProductThresholdPage(productStore.current.id, params)
    return { ...response, result: { ...response.result, data: (response.result?.data || []).map((item: ThresholdDefinition) => normalizeThreshold(item, propertyMap.value)) } }
  }
  function modeText(mode: string) { return modeOptions.value.find(item => item.value === mode)?.label || '-' }

  watch(() => productStore.current?.id, () => tableRef.value?.reload())
  return { $t, productStore, tableRef, propertyMap, columns, modeOptions, queryThresholdList, modeText, thresholdText }
}
