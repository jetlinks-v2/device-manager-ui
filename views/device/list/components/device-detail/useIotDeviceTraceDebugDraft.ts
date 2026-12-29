import {
  type DeviceDebugValue,
  type DeviceDebugOption,
  textInputValue,
  numericInputValue,
  booleanInputValue,
  selectInputValue,
  selectInputOptions,
  restoreSelectValue,
} from './iotDeviceDebugInput'
import { computed, reactive, ref, toRaw, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TraceProps, Mode } from './iotDeviceTrace.types'

/** useIotDeviceTraceDebugDraft 管理独立的设备调试状态。 */
export function useIotDeviceTraceDebugDraft(props: Readonly<TraceProps>) {
  const { t: $t } = useI18n()
  const mode = ref<Mode>('read')
  const readPropertyIds = ref<string[]>([])
  const writePropertyId = ref<string>()
  const writeValue = ref<DeviceDebugValue>()
  const functionId = ref<string>()
  const invokeInputMode = ref<'form' | 'json'>('form')
  const invokeFormValues = reactive<Record<string, DeviceDebugValue>>({})
  const invokeJsonText = ref('{}')
  const TRACE_DEBUG_MEMORY_KEY = 'jetlinks:iot-device-trace-debug-memory:v1'
  const modeOptions = computed(() => [
    { label: $t('IotDeviceDetail.trace.mode.read'), value: 'read' },
    { label: $t('IotDeviceDetail.trace.mode.write'), value: 'write' },
    { label: $t('IotDeviceDetail.trace.mode.invoke'), value: 'invoke' },
  ])
  const invokeModeOptions = computed(() => [
    { label: $t('IotDeviceDetail.trace.mode.form'), value: 'form' },
    { label: 'JSON', value: 'json' },
  ])
  const isOnline = computed(() => props.device.status === 'online')
  const readPropsList = computed(() =>
    props.properties.filter((item) => item.accessMode === 'read' || item.accessMode === 'readwrite'),
  )
  const writePropsList = computed(() =>
    props.properties.filter((item) => item.writable || item.accessMode === 'write' || item.accessMode === 'readwrite'),
  )
  const readPropertyOptions = computed(() =>
    readPropsList.value.map((item) => ({ label: `${item.name} (${item.identifier})`, value: item.identifier })),
  )
  const writePropertyOptions = computed(() =>
    writePropsList.value.map((item) => ({ label: `${item.name} (${item.identifier})`, value: item.identifier })),
  )
  const functionOptions = computed(() =>
    props.commands.map((item) => ({ label: `${item.name} (${item.identifier})`, value: item.identifier })),
  )
  const selectedFunction = computed(() =>
    props.commands.find((item) => item.identifier === functionId.value || item.id === functionId.value),
  )
  const invokeInputDefs = computed(
    () =>
      selectedFunction.value?.inputParams.map((item) => ({
        id: item.key,
        name: item.name,
        valueType: { type: item.type, elements: item.options },
        expands: { required: item.required },
      })) ?? [],
  )
  const selectedWriteProperty = computed(() =>
    writePropsList.value.find((item) => item.identifier === writePropertyId.value),
  )
  const writeValueType = computed(
    () => selectedWriteProperty.value?.valueType?.type || selectedWriteProperty.value?.dataType || 'string',
  )
  const writeValueOptions = computed(() => getValueOptions(selectedWriteProperty.value?.valueType))
  const hasAnyCapability = computed(
    () => readPropsList.value.length > 0 || writePropsList.value.length > 0 || props.commands.length > 0,
  )
  function getValueOptions(valueType?: Record<string, unknown>): DeviceDebugOption[] | undefined {
    const type = valueType?.type
    if (type === 'enum') {
      return (Array.isArray(valueType?.elements) ? valueType.elements : []).flatMap((item: Record<string, unknown>) => {
        const value = item.value
        return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? [{ label: String(item.text || item.label || value), value }]
          : []
      })
    }
    if (type === 'boolean') {
      return [
        {
          label: String(valueType?.falseText || $t('IotDeviceDetail.common.no')),
          value: scalarValue(valueType?.falseValue) ?? false,
        },
        {
          label: String(valueType?.trueText || $t('IotDeviceDetail.common.yes')),
          value: scalarValue(valueType?.trueValue) ?? true,
        },
      ]
    }
    return undefined
  }
  function isNumberType(type?: string) {
    return ['int', 'long', 'float', 'double', 'number'].includes(String(type))
  }
  function onWritePropertyChange() {
    const type = writeValueType.value
    if (type === 'boolean') writeValue.value = writeValueOptions.value?.[0]?.value ?? false
    else if (isNumberType(typeof type === 'string' ? type : undefined)) writeValue.value = 0
    else if (type === 'array') writeValue.value = '[]'
    else if (type === 'object') writeValue.value = '{}'
    else writeValue.value = undefined
  }
  function onFunctionChange() {
    Object.keys(invokeFormValues).forEach((key) => delete invokeFormValues[key])
    for (const input of invokeInputDefs.value) {
      invokeFormValues[input.id] = defaultValueForInput(input)
    }
    syncInvokeJson()
  }
  function defaultValueForInput(input: { valueType: Record<string, unknown> }) {
    const type = input?.valueType?.type
    if (type === 'boolean') return getValueOptions(input.valueType)?.[0]?.value ?? false
    if (type === 'enum') return getValueOptions(input.valueType)?.[0]?.value ?? ''
    if (isNumberType(typeof type === 'string' ? type : undefined)) return 0
    if (type === 'array') return []
    if (type === 'object') return {}
    return ''
  }
  function buildInvokePayloadFromForm() {
    const payload: Record<string, unknown> = {}
    for (const input of invokeInputDefs.value) {
      const value = invokeFormValues[input.id]
      if (value === undefined || value === null || value === '') continue
      if ((input.valueType?.type === 'object' || input.valueType?.type === 'array') && typeof value === 'string') {
        payload[input.id] = JSON.parse(value)
      } else {
        payload[input.id] = value
      }
    }
    return payload
  }
  function syncInvokeJson() {
    invokeJsonText.value = JSON.stringify(buildInvokePayloadFromForm(), null, 2)
  }
  function normalizeByCurrentMetadata() {
    const readSet = new Set(readPropsList.value.map((item) => String(item.identifier)))
    const writeSet = new Set(writePropsList.value.map((item) => String(item.identifier)))
    const functionSet = new Set(props.commands.flatMap((item) => [String(item.identifier), String(item.id)]))

    readPropertyIds.value = readPropertyIds.value.filter((id) => readSet.has(String(id)))
    if (!writePropertyId.value || !writeSet.has(String(writePropertyId.value))) {
      writePropertyId.value = undefined
      writeValue.value = undefined
    }
    if (!functionId.value || !functionSet.has(String(functionId.value))) {
      functionId.value = undefined
      Object.keys(invokeFormValues).forEach((key) => delete invokeFormValues[key])
      invokeJsonText.value = '{}'
      invokeInputMode.value = 'form'
    }
  }
  function loadMemoryForCurrentDevice() {
    mode.value = 'read'
    readPropertyIds.value = []
    writePropertyId.value = undefined
    writeValue.value = undefined
    functionId.value = undefined
    invokeInputMode.value = 'form'
    invokeJsonText.value = '{}'
    Object.keys(invokeFormValues).forEach((key) => delete invokeFormValues[key])
    if (!props.device.id) return
    try {
      const raw = localStorage.getItem(TRACE_DEBUG_MEMORY_KEY)
      if (!raw) return
      const entry = JSON.parse(raw)?.[props.device.id]
      if (!entry) return
      mode.value = ['read', 'write', 'invoke'].includes(entry.mode) ? entry.mode : 'read'
      readPropertyIds.value = Array.isArray(entry.readPropertyIds) ? entry.readPropertyIds : []
      writePropertyId.value = entry.writePropertyId || undefined
      writeValue.value = entry.writeValue
      functionId.value = entry.functionId || undefined
      invokeInputMode.value = entry.invokeInputMode === 'json' ? 'json' : 'form'
      invokeJsonText.value = typeof entry.invokeJsonText === 'string' ? entry.invokeJsonText : '{}'
      Object.keys(invokeFormValues).forEach((key) => delete invokeFormValues[key])
      if (entry.invokeFormValues && typeof entry.invokeFormValues === 'object') {
        Object.assign(invokeFormValues, entry.invokeFormValues)
      }
      normalizeByCurrentMetadata()
    } catch {
      // ignore corrupted local memory
    }
  }
  function saveMemoryForCurrentDevice() {
    if (!props.device.id) return
    try {
      const raw = localStorage.getItem(TRACE_DEBUG_MEMORY_KEY)
      const all = raw ? JSON.parse(raw) : {}
      all[props.device.id] = {
        mode: mode.value,
        readPropertyIds: [...readPropertyIds.value],
        writePropertyId: writePropertyId.value,
        writeValue: toRaw(writeValue.value),
        functionId: functionId.value,
        invokeInputMode: invokeInputMode.value,
        invokeFormValues: toRaw(invokeFormValues),
        invokeJsonText: invokeJsonText.value,
        updatedAt: Date.now(),
      }
      localStorage.setItem(TRACE_DEBUG_MEMORY_KEY, JSON.stringify(all))
    } catch {
      // ignore localStorage write errors
    }
  }
  watch(invokeInputMode, (value, oldValue) => {
    if (value === 'json' && oldValue !== 'json') syncInvokeJson()
  })
  watch(
    [mode, readPropertyIds, writePropertyId, writeValue, functionId, invokeInputMode, invokeFormValues, invokeJsonText],
    () => saveMemoryForCurrentDevice(),
    { deep: true },
  )
  watch(
    () => [props.properties, props.commands],
    () => normalizeByCurrentMetadata(),
    { deep: true },
  )
  watch(() => props.device.id, loadMemoryForCurrentDevice, { immediate: true })
  function scalarValue(value: unknown) {
    return typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string' ? value : undefined
  }
  function setWriteValue(value: DeviceDebugValue | null) {
    writeValue.value = value ?? undefined
  }
  function setWriteSelection(input: unknown) {
    const value = typeof input === 'string' || typeof input === 'number' ? input : undefined
    writeValue.value = restoreSelectValue(value, writeValueOptions.value)
  }
  function setFunctionSelection(id: string, input: unknown, valueType: Record<string, unknown>) {
    const value = typeof input === 'string' || typeof input === 'number' ? input : undefined
    invokeFormValues[id] = restoreSelectValue(value, getValueOptions(valueType))
  }
  return {
    textInputValue,
    numericInputValue,
    booleanInputValue,
    selectInputValue,
    selectInputOptions,
    setWriteValue,
    setWriteSelection,
    setFunctionSelection,
    mode,
    readPropertyIds,
    writePropertyId,
    writeValue,
    functionId,
    invokeInputMode,
    invokeFormValues,
    invokeJsonText,
    modeOptions,
    invokeModeOptions,
    isOnline,
    readPropertyOptions,
    writePropertyOptions,
    functionOptions,
    selectedFunction,
    invokeInputDefs,
    writeValueType,
    writeValueOptions,
    hasAnyCapability,
    getValueOptions,
    isNumberType,
    onWritePropertyChange,
    onFunctionChange,
    buildInvokePayloadFromForm,
  }
}
