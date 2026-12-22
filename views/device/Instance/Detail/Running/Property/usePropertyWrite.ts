import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { setProperty } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
import type { HistoryProperty } from './Detail/propertyHistoryModel'
interface PropertyForm { validate(): Promise<unknown>; resetFields(): void }

/** 属性写入锁包含异步校验阶段，关闭或换设备后迟到回执不会关闭新弹窗。 */
export function usePropertyWrite(props: { data: HistoryProperty }, close: () => void) {
  const { t } = useI18n(), device = useInstanceStore(), formRef = ref<PropertyForm>()
  const loading = ref(false), error = ref(''), modelRef = reactive<{ propertyValue: unknown }>({ propertyValue: undefined })
  let generation = 0, disposed = false
  const invalidate = () => { generation++; loading.value = false; error.value = ''; modelRef.propertyValue = undefined }
  const handleCancel = () => { invalidate(); close() }
  const options = computed(() => props.data.valueType?.type === 'enum' ? props.data.valueType.elements?.map((item: { text?: string; value: unknown }) => ({ label: item.text, value: item.value }))
    : props.data.valueType?.type === 'boolean' ? [{ label: props.data.valueType.falseText, value: props.data.valueType.falseValue }, { label: props.data.valueType.trueText, value: props.data.valueType.trueValue }] : undefined)
  const handleSave = async () => {
    if (loading.value || !device.current.id || !props.data.id) return
    const version = generation, id = device.current.id, propertyId = props.data.id
    loading.value = true; error.value = ''
    try {
      await formRef.value?.validate()
      if (disposed || version !== generation) return
      const response = await setProperty(id, { [propertyId]: cloneDeep(modelRef.propertyValue) })
      if (disposed || version !== generation) return
      if (response.status !== 200 || response.success === false) throw new Error(t('ThingModelEditor.saveFailed'))
      onlyMessage(t('Product.index.660348-18')); formRef.value?.resetFields(); close()
    } catch (reason) {
      if (!disposed && version === generation && !(reason && typeof reason === 'object' && 'errorFields' in reason)) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed')
    } finally { if (!disposed && version === generation) loading.value = false }
  }
  watch([() => device.current.id, () => props.data.id], invalidate, { flush: 'sync' })
  onScopeDispose(() => { disposed = true; generation++ })
  return { formRef, loading, error, modelRef, options, handleSave, handleCancel,
    rules: computed(() => ({ propertyValue: [{ required: true, message: t('Property.Save.639194-1') }] })) }
}
