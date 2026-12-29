import { computed, inject, onScopeDispose, reactive, ref, watch, type Ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import { queryProductVirtualProperty, getStreamingAggType } from '../../../../../../../api/product'
import { queryDeviceVirtualProperty } from '../../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../../store/instance'
import { useProductStore } from '../../../../../../../store/product'
import { useTableWrapper } from '../../../../../../../components/Metadata/context'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'

export type SourceType = 'device' | 'manual' | 'rule'
export interface VirtualRuleDraft {
  triggerProperties: string[]
  type?: 'script' | 'window'
  script?: string
  isVirtualRule: boolean
  windowType: string
  aggType?: string
  window: { span?: number; every?: number }
}
export interface VirtualRuleProps { value: MetadataItem; source: SourceType; dataSource?: MetadataItem[]; record?: MetadataItem }
const initialRule = (): VirtualRuleDraft => ({ triggerProperties: ['*'], script: '', isVirtualRule: false, windowType: 'undefined', window: {} })

/** 规则编辑持有独立草稿，按对象、属性和来源隔离异步读取。 */
export function useVirtualRule(props: VirtualRuleProps) {
  const { t } = useI18n(), instance = useInstanceStore(), product = useProductStore()
  const target = inject<'device' | 'product'>('_metadataType', 'product')
  const tableWrapperRef = useTableWrapper(), formRef = ref<FormInstance>()
  const dataSource = inject<Ref<MetadataItem[]>>('metadataSource', ref([]))
  const aggList = ref<Array<{ label: string; value: string }>>([])
  const formData = reactive({ type: cloneDeep(props.value.expands?.type ?? []) as string[], virtualRule: initialRule() })
  const loading = ref(false), error = ref('')
  let version = 0, disposed = false
  const typeOptions = computed(() => props.source === 'manual' ? [{ value: 'write', label: t('VirtualRule.index.946602-19') }]
    : props.source === 'rule' ? [{ value: 'report', label: t('VirtualRule.index.946602-20') }]
      : [{ value: 'read', label: t('VirtualRule.index.946602-21') }, { value: 'write', label: t('VirtualRule.index.946602-19') }, { value: 'report', label: t('VirtualRule.index.946602-20') }])
  const options = computed(() => dataSource.value.filter(item => item.id && item.id !== props.value.id))
  const windowTypeChange = () => { formData.virtualRule.window = {} }
  const resetDraft = () => {
    const local = cloneDeep(props.value.expands?.virtualRule ?? {})
    formData.virtualRule = { ...initialRule(), ...local, triggerProperties: local.triggerProperties?.length ? local.triggerProperties : ['*'] }
  }
  async function handleSearch() {
    const generation = ++version
    resetDraft()
    if (props.source !== 'rule' || !props.value.id) return
    loading.value = true
    error.value = ''
    try {
      const response = target === 'product'
        ? await queryProductVirtualProperty(product.current.id, props.value.id)
        : await queryDeviceVirtualProperty(instance.current.productId, instance.current.id, props.value.id)
      if (disposed || generation !== version || props.source !== 'rule') return
      if (response.status === 200 && response.result) {
        const triggers = props.value.expands?.virtualRule?.triggerProperties ?? response.result.triggerProperties
        formData.virtualRule = { ...initialRule(), ...cloneDeep(response.result.rule), triggerProperties: triggers?.length ? cloneDeep(triggers) : ['*'] }
      }
    } catch (reason) { if (!disposed && generation === version) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
    finally { if (!disposed && generation === version) loading.value = false }
  }
  async function loadAggregations() {
    try {
      const response = await getStreamingAggType()
      if (!disposed && response.status === 200) aggList.value = response.result.map((item: { text: string; value: string }) => ({ label: item.text, value: item.value }))
    } catch (reason) { if (!disposed) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
  }
  const _virtualRule = computed(() => {
    const windowed = formData.virtualRule.windowType !== 'undefined'
    return { type: formData.type, virtualRule: { ...formData.virtualRule, type: windowed ? 'window' : 'script', isVirtualRule: windowed,
      triggerProperties: formData.virtualRule.triggerProperties.includes('*') ? [] : formData.virtualRule.triggerProperties } }
  })
  const onSave = async () => {
    await formRef.value?.validate()
    if (loading.value || error.value) throw new Error(error.value || t('ThingModelEditor.saveFailed'))
    return props.source === 'rule' ? cloneDeep(_virtualRule.value) : { type: cloneDeep(formData.type) }
  }
  watch(() => props.value.expands?.type, value => { formData.type = cloneDeep(value ?? []) }, { immediate: true, deep: true })
  watch(() => [props.source, props.value.id, target === 'product' ? product.current.id : instance.current.id], () => { version++; void handleSearch() }, { immediate: true })
  void loadAggregations()
  onScopeDispose(() => { disposed = true; version++ })
  return { $t: t, formRef, formData, tableWrapperRef, aggList, options, typeOptions, _virtualRule, loading, error, handleSearch, onSave, windowTypeChange }
}
