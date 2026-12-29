import { computed, ref } from 'vue'
import { Form } from 'ant-design-vue'
import type { ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import { firmwareSelectionResultTerms, type FirmwareSelectionKind, type FirmwareSelectionResult } from '../firmwareDeviceSelection'
export interface FirmwareSelectionFieldProps { modelValue?: ConditionFilterTerm[]; data?: { view?: boolean }; productId?: string }
export type FirmwareSelectionFieldEvents = { (event: 'update:modelValue', terms: ConditionFilterTerm[]): void; (event: 'change', terms: ConditionFilterTerm[]): void }

/** 选择草稿通过确认事件一次提交，取消只关闭选择器，不修改原条件。 */
export function useFirmwareSelectionField(props: FirmwareSelectionFieldProps, emit: FirmwareSelectionFieldEvents) {
  const context = Form.useInjectFormItemContext(), selectType = ref<FirmwareSelectionKind>('Self'), visible = ref(false)
  const selected = computed(() => props.modelValue)
  function handleOk(value: FirmwareSelectionResult, kind: FirmwareSelectionKind) {
    selectType.value = kind
    const terms = firmwareSelectionResultTerms(value, kind)
    emit('update:modelValue', terms); emit('change', terms); context.onFieldChange(); visible.value = false
  }
  function onVisible() { if (!props.data?.view) visible.value = true }
  return { selectType, visible, selected, handleOk, onVisible }
}
