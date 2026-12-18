import { reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { Form } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
export interface BooleanParameters { trueText?: string; trueValue?: string | number | boolean; falseText?: string; falseValue?: string | number | boolean }
interface BooleanDraft { trueText: string; trueValue: string | number | boolean; falseText: string; falseValue: string | number | boolean }
type BooleanEmit = {
  (event: 'update:trueText', value: string): void
  (event: 'update:falseText', value: string): void
  (event: 'update:trueValue', value: string | number | boolean): void
  (event: 'update:falseValue', value: string | number | boolean): void
  (event: 'confirm', value: BooleanDraft): void
  (event: 'cancel'): void
}
/** 四个标量沿历史事件分别提交，0、false 和空文案保持用户原值。 */
export function useBooleanParameters(props: BooleanParameters, emit: BooleanEmit) {
  const { t } = useI18n(), context = Form.useInjectFormItemContext(), visible = ref(false), formRef = ref<FormInstance>(), saving = ref(false)
  const source = (): BooleanDraft => ({ trueText: props.trueText ?? t('Array.index.399995-3'), trueValue: props.trueValue ?? 'true', falseText: props.falseText ?? t('Array.index.399995-4'), falseValue: props.falseValue ?? 'false' })
  const formData = reactive({ value: source() })
  const onOk = async () => {
    if (saving.value) return
    saving.value = true
    try {
      await formRef.value?.validate()
      const value = { ...formData.value }
      emit('update:trueText', value.trueText); emit('update:trueValue', value.trueValue)
      emit('update:falseText', value.falseText); emit('update:falseValue', value.falseValue)
      emit('confirm', value); context.onFieldChange(); visible.value = false
    } catch { /* 由原表单字段显示校验失败，保留当前草稿。 */ }
    finally { saving.value = false }
  }
  const onCancel = () => { formRef.value?.resetFields(); formData.value = source(); emit('cancel') }
  watch(() => [props.trueText, props.trueValue, props.falseText, props.falseValue], () => { formData.value = source() })
  return { formRef, visible, formData, onOk, onCancel }
}
