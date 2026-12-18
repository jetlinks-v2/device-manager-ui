import { computed, inject, provide, ref, watch, type Ref } from 'vue'
import { Form } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useInstanceStore } from '../../../../../../store/instance'
import { resetRule } from '../../../../../../api/instance'
import { useTableWrapper } from '../../../../../../components/Metadata/context'
import { sourceType } from '../utils'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { VirtualRuleDraft } from './VirtualRule/useVirtualRule'

export type SourceValue = 'device' | 'manual' | 'rule' | ''
export interface MetadataSourceValue { source?: SourceValue; type?: string[]; virtualRule?: VirtualRuleDraft; [key: string]: unknown }
export interface MetadataSourceProps { value: MetadataSourceValue; target?: string; isProduct: boolean; record: MetadataItem; disabled: boolean }
type SourceEmit = { (event: 'update:value', value: MetadataSourceValue): void; (event: 'dropdownVisibleChange', open: boolean): void }

/** 来源只管理当前字段意图，规则读取由规则编辑器唯一持有，避免打开弹层时重复请求。 */
export function useMetadataSource(props: MetadataSourceProps, emit: SourceEmit) {
  const { t } = useI18n(), instance = useInstanceStore(), formItem = Form.useInjectFormItemContext()
  const tableWrapperRef = useTableWrapper(), select = ref<{ focus(): void }>()
  const dataSource = inject<Ref<MetadataItem[]>>('metadataSource', ref([]))
  const PropertySource = sourceType.filter(item => isNoCommunity || item.value !== 'rule')
  const myValue = ref<SourceValue>(), modalVisible = ref(false), resetting = ref(false), error = ref('')
  const virtualRuleRef = ref<{ onSave(): Promise<{ type: string[]; virtualRule?: VirtualRuleDraft }> }>()
  const showReset = computed(() => myValue.value === 'rule' && props.target === 'device' && props.isProduct)
  provide('target', props.target)
  const updateValue = (value: Partial<MetadataSourceValue>) => {
    emit('update:value', { ...props.value, ...value })
    formItem.onFieldChange()
  }
  const onChange = (source: unknown) => {
    if (source !== 'device' && source !== 'manual' && source !== 'rule' && source !== '') return
    const value = source
    myValue.value = value
    updateValue({ source: value, type: value === 'manual' ? ['write'] : ['report'] })
  }
  const confirm = async () => {
    const data = await virtualRuleRef.value?.onSave()
    if (!data) return
    updateValue({ ...data, source: myValue.value })
    modalVisible.value = false
  }
  const resetRules = async () => {
    if (resetting.value || props.disabled || !showReset.value) return
    resetting.value = true
    error.value = ''
    try {
      const response = await resetRule(instance.current.productId, instance.current.id, [props.record.id])
      if (response.status === 200) onlyMessage(t('components.Source.418270-4'))
      else throw new Error(t('ThingModelEditor.saveFailed'))
    } catch (reason) { error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
    finally { resetting.value = false }
  }
  watch(() => props.value.source, source => { myValue.value = source || undefined }, { immediate: true })
  return { $t: t, tableWrapperRef, select, dataSource, PropertySource, myValue, modalVisible, virtualRuleRef,
    showReset, resetting, error, onChange, confirm, resetRules }
}
