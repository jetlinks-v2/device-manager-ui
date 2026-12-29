import { computed, onScopeDispose, reactive, ref, toRaw } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { useInstanceStore } from '../../../../../../../store/instance'
import { executeFunctions, readProperties, settingProperties } from '../../../../../../../api/instance'
import { diagnosisFunctionParameters, type DiagnosisDraft, type DiagnosisMetadata } from './diagnosisCommandModel'
export interface DeviceDiagnosisFunctionEvents {
  (event: 'update:modelValue', value: DiagnosisDraft): void
}

/** 读写与功能调用共享一个提交锁，参数草稿由当前诊断表单持有。 */
export function useDeviceDiagnosisFunction(_emit: DeviceDiagnosisFunctionEvents) {
  const { t: $t } = useI18n(),
    instanceStore = useInstanceStore(),
    formRef = ref<FormInstance>(),
    inputsRef = ref<{ onSave: () => Promise<boolean> } | null>(null)
  const modelRef = reactive<DiagnosisDraft>({
    type: undefined,
    properties: undefined,
    function: undefined,
    inputs: [],
    propertyValue: undefined,
  })
  const saving = ref(false),
    error = ref('')
  let disposed = false
  const metadata = computed<DiagnosisMetadata>(() => {
    try {
      return JSON.parse(instanceStore.current?.metadata || '{}')
    } catch {
      return {}
    }
  })
  const _properties = computed(() => {
    if (modelRef.type === 'INVOKE_FUNCTION') return metadata.value.functions || []
    const mode = modelRef.type === 'WRITE_PROPERTY' ? 'write' : modelRef.type === 'READ_PROPERTY' ? 'read' : undefined
    return (metadata.value.properties || []).filter((field) => mode && field.expands?.type?.includes(mode))
  })
  function filterOption(input: string, option?: { label?: unknown }) {
    return String(option?.label ?? '')
      .toLowerCase()
      .includes(input.toLowerCase())
  }
  function onChange() {
    modelRef.properties = undefined
    modelRef.function = undefined
    modelRef.propertyValue = undefined
    modelRef.inputs = []
    error.value = ''
  }
  function funcChange(value: unknown) {
    const id = typeof value === 'string' ? value : ''
    modelRef.inputs = (metadata.value.functions?.find((field) => field.id === id)?.inputs || []).map((field) => ({
      id: field.id,
      name: field.name,
      value: undefined,
      valueType: field.valueType || { type: 'string' },
      required: field.expands?.required,
    }))
  }
  async function saveBtn() {
    if (disposed || saving.value) return false
    saving.value = true
    error.value = ''
    const id = instanceStore.current?.id
    try {
      try {
        await formRef.value?.validate()
      } catch {
        return false
      }
      if (disposed || !id || id !== instanceStore.current?.id) return false
      if (modelRef.type === 'INVOKE_FUNCTION' && modelRef.inputs.length) {
        if (!(await inputsRef.value?.onSave())) return false
        if (disposed || id !== instanceStore.current?.id) return false
      }
      const values = toRaw(modelRef)
      if (values.type === 'READ_PROPERTY') await readProperties(id, [values.properties || ''])
      else if (values.type === 'WRITE_PROPERTY')
        await settingProperties(id, { [values.properties || '']: values.propertyValue })
      else await executeFunctions(id, values.function || '', diagnosisFunctionParameters(values.inputs))
      return true
    } catch (reason) {
      if (!disposed) error.value = reason instanceof Error ? reason.message : $t('IotDeviceDetail.trace.sendFailed')
      return false
    } finally {
      if (!disposed) saving.value = false
    }
  }
  onScopeDispose(() => {
    disposed = true
  })
  return {
    $t,
    formRef,
    filterOption,
    inputsRef,
    modelRef,
    metadata,
    _properties,
    onChange,
    funcChange,
    saveBtn,
    saving,
    error,
  }
}
