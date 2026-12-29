import { reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'
type StringEmit = { (event: 'update:value', value: MetadataValueType): void; (event: 'confirm', value: MetadataValueType): void; (event: 'cancel'): void }

/** 文本约束沿 expands.maxLength 保存，取消恢复原草稿且保留未知扩展。 */
export function useStringParameters(props: { value: MetadataValueType }, emit: StringEmit) {
  const formRef = ref<FormInstance>(), visible = ref(false), formData = reactive({ maxLength: props.value.maxLength ?? props.value.expands?.maxLength })
  const onOk = () => {
    const value = { ...props.value, expands: { ...props.value.expands, maxLength: formData.maxLength } }
    emit('update:value', value); emit('confirm', value); visible.value = false
  }
  const onCancel = () => { formRef.value?.resetFields(); formData.maxLength = props.value.maxLength ?? props.value.expands?.maxLength; emit('cancel') }
  watch(() => props.value, value => { formData.maxLength = value.maxLength ?? value.expands?.maxLength })
  return { formRef, visible, formData, onOk, onCancel }
}
