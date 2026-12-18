import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTableWrapper } from '../Metadata/context'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { RuleDebugDefinition } from './Debug/useRuleDebug'
import type { RuleEditorSuggestion } from './Editor/useRuleCodeEditor'
export interface RuleEditorProps {
  value?: string; id?: string; virtualRule?: RuleDebugDefinition
  aggList?: Array<{ label: string; value: string }>
  propertiesOptions?: MetadataItem[]
}
type EditorEmit = { (event: 'save', value?: string): void; (event: 'close'): void }

/** 规则弹窗拥有代码草稿；提示由当前属性及语言直接派生，不向模型写入默认值。 */
export function useRuleEditorSession(props: RuleEditorProps, emit: EditorEmit) {
  const { t } = useI18n(), _value = ref(props.value), tableWrapperRef = useTableWrapper()
  const editor = ref<{ addOperatorValue(value: string): void }>()
  const aggType = computed(() => props.aggList?.find(item => item.value === props.virtualRule?.aggType)?.label)
  const tips = computed<RuleEditorSuggestion[]>(() => (props.propertiesOptions || []).filter(item => item.id !== props.id).flatMap(item => [
    { label: t('FRuleEditor.index.911643-9', [item.name]), insertText: `$recent ("${item.id}")`, kind: 18 },
    { label: t('FRuleEditor.index.911643-10', [item.name]), insertText: `$lastState("${item.id}")`, kind: 18 },
  ]))
  return { modalContainer: () => tableWrapperRef.value || document.body, $t: t, _value, tableWrapperRef, tips, aggType, editor, handleCancel: () => emit('close'),
    handleOk: () => emit('save', _value.value), addOperatorValue: (value: string) => editor.value?.addOperatorValue(value) }
}
