import { computed, onScopeDispose, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { omit } from 'lodash-es'
import { useStoreType } from '../hooks/useStorageType'
import { queryDeviceVirtualProperty } from '../../../../../../api/instance'
import { queryProductVirtualProperty } from '../../../../../../api/product'
import { useInstanceStore } from '../../../../../../store/instance'
import { useProductStore } from '../../../../../../store/product'
import { getTypeMap, findTypeItem } from '../../../../../../components/Metadata/components/Type/data'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { ColumnType } from 'ant-design-vue/es/table'
export interface PropertyDefinitionProps { data: MetadataItem; type?: string; unitOptions: Array<{ label: string; value: string | number }> }

/** 属性定义查看只派生展示值，规则读取随当前对象切换失效。 */
export function usePropertyDefinition(props: PropertyDefinitionProps, emit: (event: 'cancel') => void) {
  const { t } = useI18n(), instance = useInstanceStore(), product = useProductStore()
  const { settingData } = useStoreType(props.type || '')
  const TypeStringMap = computed(() => getTypeMap(t))
  const sourceMap = computed<Record<string, string>>(() => ({ device: t('DetailModal.PropertiesModal.254343-15'), manual: t('DetailModal.PropertiesModal.254343-16'), rule: t('DetailModal.PropertiesModal.254343-17') }))
  const readTypeText = computed(() => {
    const labels: Record<string, string> = { read: t('DetailModal.PropertiesModal.254343-18'), write: t('DetailModal.PropertiesModal.254343-19'), report: t('DetailModal.PropertiesModal.254343-20') }
    return props.data.expands?.type?.map((key: string) => labels[key] || key).join('、')
  })
  const ruleRecord = reactive<{ visible: boolean; value?: string }>({ visible: false })
  const unitLabel = computed(() => props.unitOptions.find(item => item.value === props.data.valueType?.unit)?.label || props.data.valueType?.unit)
  const dataTypeTable = computed(() => ({ dataSource: props.data.valueType?.type === 'array' ? props.data.valueType.elementType : omit(props.data.valueType, ['type']) }))
  const metrics = computed(() => ({ columns: [
    { title: t('DetailModal.PropertiesModal.254343-21'), dataIndex: 'serial', width: 60 },
    { title: t('DetailModal.PropertiesModal.254343-22'), dataIndex: 'id', ellipsis: true },
    { title: t('DetailModal.PropertiesModal.254343-23'), dataIndex: 'name', ellipsis: true },
    { title: t('DetailModal.PropertiesModal.254343-24'), dataIndex: 'value', width: 150 },
  ] satisfies ColumnType[], dataSource: props.data.expands?.metrics || [] }))
  const showMetrics = computed(() => props.data.expands?.metrics?.length)
  const showSetting = computed(() => Object.keys(omit(props.data.expands || {}, ['type', 'source'])).length)
  let generation = 0, disposed = false
  async function getRuleDetail() {
    const version = ++generation
    ruleRecord.value = undefined
    if (props.data.expands?.source !== 'rule' || !props.data.id) return
    try {
      const response = props.type === 'product' ? await queryProductVirtualProperty(product.current.id, props.data.id)
        : await queryDeviceVirtualProperty(instance.current.productId, instance.current.id, props.data.id)
      if (!disposed && generation === version && response.success) ruleRecord.value = response.result.rule?.script
    } catch { /* 查询失败保留既有空规则展示，底层请求客户端提供错误反馈。 */ }
  }
  watch(() => [props.data.id, props.data.expands?.source, props.type, product.current.id, instance.current.id], () => { void getRuleDetail() }, { immediate: true })
  onScopeDispose(() => { disposed = true; generation++ })
  const cancel = () => emit('cancel')
  return { $t: t, TypeStringMap, sourceMap, readTypeText, ruleRecord, unitLabel, dataTypeTable, metrics,
    showMetrics, showSetting, settingData, findTypeItem, cancel, ok: cancel,
    showRuleDetail: () => { ruleRecord.visible = true }, onCloseRule: () => { ruleRecord.visible = false; ruleRecord.value = undefined } }
}
