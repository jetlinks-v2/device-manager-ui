import { message } from 'ant-design-vue'
import { computed, ref, toRaw, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import {
  sendDeviceMessage,
} from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
import { isDeviceMessageResponseSuccessful } from '../../../../../../utils/deviceMessageResult'
import { nowText, extractTraceparent, traceIdFromTraceparent, findTraceIdDeep, safePayloadText } from '../traceDebugResponse'

/**
 * 调试面板拥有当前设备的本地草稿、校验后的命令输入和结果反馈，TraceLog 仅接收成功命令的 trace-match。
 * 元数据或设备切换时重建可选项并保存当前设备草稿；命令在点击时捕获设备身份和请求代次，旧设备、
 * 重复命令或卸载后的响应不能写入新设备结果，也不能提前清除新命令的 loading。localStorage 只由
 * 当前组件作用域读写，组件卸载由 Vue 停止 watch，设备切换由会话代次使迟到响应失效。
 */
export function useTraceDebugPanel(emit: (event: 'trace-match', traceId: string) => void) {
  const { t: $t } = useI18n()
  const instanceStore = useInstanceStore()
  const mode = ref<'read' | 'write' | 'invoke'>('read')
  const loading = ref(false)

  const readPropertyIds = ref<string[]>([])
  const writePropertyId = ref<string | undefined>()
  const writeValue = ref<any>(undefined)

  const functionId = ref<string | undefined>()
  const invokeInputMode = ref<'form' | 'json'>('form')
  const invokeFormValues = ref<Record<string, any>>({})
  const invokeJsonText = ref('')
  const invokeResult = ref<{
    success: boolean
    time: string
    traceId?: string
    payload?: string
  } | null>(null)
  const TRACE_DEBUG_MEMORY_KEY = 'jetlinks:device-trace-debug-memory:v1'
  let commandSequence = 0

  const metadata = computed(() => {
    try {
      return JSON.parse(instanceStore.current?.metadata || '{}') as {
        properties?: any[]
        functions?: any[]
      }
    } catch {
      return {} as { properties?: any[]; functions?: any[] }
    }
  })

  const isOnline = computed(() => instanceStore.current?.state?.value === 'online')
  const currentDeviceId = computed(() => instanceStore.current?.id || '')

  const modeOptions = computed(() => [
    { label: $t('Function.index.125063-0'), value: 'read' },
    { label: $t('Function.index.125063-1'), value: 'write' },
    { label: $t('Function.index.125063-2'), value: 'invoke' },
  ])

  const readPropsList = computed(() =>
    (metadata.value.properties || []).filter((p: any) => (p.expands?.type || []).includes('read')),
  )

  const writePropsList = computed(() =>
    (metadata.value.properties || []).filter((p: any) => (p.expands?.type || []).includes('write')),
  )

  const readPropertyOptions = computed(() =>
    readPropsList.value.map((p: any) => ({
      value: p.id,
      label: p.name ? `${p.name} (${p.id})` : p.id,
    })),
  )

  const writePropertyOptions = computed(() =>
    writePropsList.value.map((p: any) => ({
      value: p.id,
      label: p.name ? `${p.name} (${p.id})` : p.id,
    })),
  )

  const functionList = computed(() => metadata.value.functions || [])

  const functionMap = computed(() => {
    const map: Record<string, any> = {}
    functionList.value.forEach((fn: any) => {
      if (fn?.id) map[fn.id] = fn
    })
    return map
  })

  const functionOptions = computed(() =>
    functionList.value.map((f: any) => ({
      value: f.id,
      label: f.name ? `${f.name} (${f.id})` : f.id,
    })),
  )

  const invokeModeOptions = computed(() => [
    { label: $t('InstanceDeviceAccess.traceDebug.invokeModeForm'), value: 'form' },
    { label: $t('InstanceDeviceAccess.traceDebug.invokeModeJson'), value: 'json' },
  ])

  const selectedFunction = computed(() =>
    functionId.value ? functionMap.value[functionId.value] : undefined,
  )

  const invokeInputDefs = computed<any[]>(() => selectedFunction.value?.inputs || [])

  const selectedWriteProperty = computed(() =>
    writePropsList.value.find((p: any) => p.id === writePropertyId.value),
  )

  const writeValueType = computed(
    () => selectedWriteProperty.value?.valueType?.type || selectedWriteProperty.value?.dataType || 'string',
  )

  const writeValueOptions = computed(() => {
    const p = selectedWriteProperty.value
    const vt = p?.valueType
    const t = vt?.type || p?.dataType
    if (t === 'enum') {
      return (vt?.elements || []).map((item: any) => ({
        label: item?.text,
        value: item?.value,
      }))
    }
    if (t === 'boolean') {
      return [
        { label: vt?.falseText, value: vt?.falseValue },
        { label: vt?.trueText, value: vt?.trueValue },
      ]
    }
    return undefined
  })

  function getValueOptions(valueType: any) {
    const t = valueType?.type
    if (t === 'enum') {
      return (valueType?.elements || []).map((item: any) => ({
        label: item?.text,
        value: item?.value,
      }))
    }
    if (t === 'boolean') {
      return [
        { label: valueType?.falseText, value: valueType?.falseValue },
        { label: valueType?.trueText, value: valueType?.trueValue },
      ]
    }
    return undefined
  }

  function defaultValueForInput(input: any): any {
    const dv = input?.valueType?.expands?.defaultValue
    if (dv !== undefined) return dv
    const t = input?.valueType?.type
    if (t === 'boolean') {
      if (input?.valueType?.falseValue !== undefined) return input.valueType.falseValue
      return false
    }
    if (t === 'enum') {
      const first = input?.valueType?.elements?.[0]
      if (first?.value !== undefined) return first.value
    }
    return null
  }

  function buildInvokePayloadFromForm(includeTemplate = false): Record<string, any> {
    const defs = invokeInputDefs.value || []
    const values = invokeFormValues.value || {}
    const out: Record<string, any> = {}
    for (const input of defs) {
      const has = Object.prototype.hasOwnProperty.call(values, input.id)
      const v = values[input.id]
      if (has && v !== undefined && v !== null && v !== '') {
        out[input.id] = v
        continue
      }
      if (includeTemplate) {
        out[input.id] = defaultValueForInput(input)
      }
    }
    return out
  }

  function syncInvokeJsonFromForm(includeTemplate = false) {
    if (!functionId.value) {
      invokeJsonText.value = ''
      return
    }
    const payload = buildInvokePayloadFromForm(includeTemplate)
    invokeJsonText.value = JSON.stringify(payload, null, 2)
  }

  function setInvokeResult(resp: any) {
    const success = isDeviceMessageResponseSuccessful(resp)
    const traceparent = extractTraceparent(resp)
    const traceId = traceIdFromTraceparent(traceparent) || findTraceIdDeep(resp)
    invokeResult.value = {
      success,
      time: nowText(),
      traceId,
      payload: safePayloadText(resp),
    }
    if (traceId) emit('trace-match', traceId)
  }

  const hasAnyCapability = computed(
    () =>
      readPropsList.value.length > 0 ||
      writePropsList.value.length > 0 ||
      functionList.value.length > 0,
  )

  const filterPropertyOption = (input: string, option: any) => {
    const q = input.toLowerCase()
    return String(option?.label ?? '')
      .toLowerCase()
      .includes(q)
  }

  function resetWriteValue() {
    writeValue.value = undefined
  }

  function onWritePropertyChange() {
    resetWriteValue()
    const p = selectedWriteProperty.value
    if (!p) return
    const t = p?.valueType?.type || p?.dataType
    if (t === 'boolean' && p?.valueType?.falseValue !== undefined) {
      writeValue.value = p.valueType.falseValue
    }
  }

  function onFunctionChange(val: unknown) {
    invokeFormValues.value = {}
    invokeJsonText.value = ''
    invokeInputMode.value = 'form'
    if (typeof val !== 'string' || !val) return
    const arr = functionMap.value[val]?.inputs || []
    const next: Record<string, any> = {}
    arr.forEach((item: any) => {
      const defaultValue = item?.valueType?.expands?.defaultValue
      if (defaultValue !== undefined) next[item.id] = defaultValue
    })
    invokeFormValues.value = next
    // 首次进入该功能时，自动准备模板 JSON
    syncInvokeJsonFromForm(true)
  }

  function buildMetadataSignature(): string {
    const props = (metadata.value.properties || [])
      .map((p: any) => {
        const types = Array.isArray(p?.expands?.type) ? [...p.expands.type].sort().join(',') : ''
        return `${p?.id || ''}:${types}:${p?.valueType?.type || p?.dataType || ''}`
      })
      .sort()
      .join('|')
    const funcs = (metadata.value.functions || [])
      .map((fn: any) => {
        const inputs = (fn?.inputs || [])
          .map((i: any) => `${i?.id || ''}:${i?.valueType?.type || ''}`)
          .sort()
          .join(',')
        return `${fn?.id || ''}:${inputs}`
      })
      .sort()
      .join('|')
    return `${props}#${funcs}`
  }

  const metadataSignature = computed(() => buildMetadataSignature())

  function normalizeByCurrentMetadata() {
    const readSet = new Set(readPropsList.value.map((p: any) => String(p.id)))
    const writeSet = new Set(writePropsList.value.map((p: any) => String(p.id)))
    const functionSet = new Set(functionList.value.map((f: any) => String(f.id)))

    const nextReadIds = (readPropertyIds.value || []).filter((id) => readSet.has(String(id)))
    if (nextReadIds.join('|') !== (readPropertyIds.value || []).join('|')) {
      readPropertyIds.value = nextReadIds
    }

    if (!writePropertyId.value || !writeSet.has(String(writePropertyId.value))) {
      writePropertyId.value = undefined
      resetWriteValue()
    }

    if (!functionId.value || !functionSet.has(String(functionId.value))) {
      functionId.value = undefined
      invokeFormValues.value = {}
      invokeJsonText.value = ''
      invokeInputMode.value = 'form'
      return
    }

    const defs = functionMap.value[functionId.value]?.inputs || []
    const allow = new Set(defs.map((d: any) => d.id))
    const current = invokeFormValues.value || {}
    const normalized: Record<string, any> = {}
    Object.keys(current).forEach((k) => {
      if (allow.has(k)) normalized[k] = current[k]
    })
    defs.forEach((item: any) => {
      if (!(item.id in normalized)) {
        const dv = item?.valueType?.expands?.defaultValue
        if (dv !== undefined) normalized[item.id] = dv
      }
    })
    if (JSON.stringify(normalized) !== JSON.stringify(current)) {
      invokeFormValues.value = normalized
    }
  }

  function loadMemoryForCurrentDevice() {
    const deviceId = currentDeviceId.value
    if (!deviceId) return
    try {
      const raw = localStorage.getItem(TRACE_DEBUG_MEMORY_KEY)
      if (!raw) return
      const all = JSON.parse(raw) as Record<string, any>
      const entry = all?.[deviceId]
      if (!entry) return
      mode.value = ['read', 'write', 'invoke'].includes(entry.mode) ? entry.mode : 'read'
      readPropertyIds.value = Array.isArray(entry.readPropertyIds) ? entry.readPropertyIds : []
      writePropertyId.value = entry.writePropertyId || undefined
      writeValue.value = entry.writeValue
      functionId.value = entry.functionId || undefined
      invokeInputMode.value = entry.invokeInputMode === 'json' ? 'json' : 'form'
      invokeJsonText.value = typeof entry.invokeJsonText === 'string' ? entry.invokeJsonText : ''
      if (entry.invokeFormValues && typeof entry.invokeFormValues === 'object') {
        invokeFormValues.value = entry.invokeFormValues
      } else if (Array.isArray(entry.functionInputs)) {
        // 兼容旧版本缓存结构
        const legacy: Record<string, any> = {}
        entry.functionInputs.forEach((item: any) => {
          if (item?.id) legacy[item.id] = item.value
        })
        invokeFormValues.value = legacy
      } else {
        invokeFormValues.value = {}
      }
      normalizeByCurrentMetadata()
    } catch {
      // ignore corrupted local memory
    }
  }

  function saveMemoryForCurrentDevice() {
    const deviceId = currentDeviceId.value
    if (!deviceId) return
    try {
      const raw = localStorage.getItem(TRACE_DEBUG_MEMORY_KEY)
      const all = raw ? (JSON.parse(raw) as Record<string, any>) : {}
      all[deviceId] = {
        mode: mode.value,
        readPropertyIds: [...readPropertyIds.value],
        writePropertyId: writePropertyId.value,
        writeValue: toRaw(writeValue.value),
        functionId: functionId.value,
        invokeInputMode: invokeInputMode.value,
        invokeFormValues: toRaw(invokeFormValues.value || {}),
        invokeJsonText: invokeJsonText.value,
        metadataSignature: metadataSignature.value,
        updatedAt: Date.now(),
      }
      localStorage.setItem(TRACE_DEBUG_MEMORY_KEY, JSON.stringify(all))
    } catch {
      // ignore localStorage write errors
    }
  }

  watch(
    [currentDeviceId, metadataSignature],
    () => {
      loadMemoryForCurrentDevice()
      normalizeByCurrentMetadata()
      if (functionId.value && !invokeJsonText.value.trim()) {
        syncInvokeJsonFromForm(true)
      }
    },
    { immediate: true },
  )

  watch(currentDeviceId, () => {
    commandSequence += 1
    loading.value = false
    invokeResult.value = null
  }, { flush: 'sync' })

  watch(
    invokeInputMode,
    (v, prev) => {
      if (v === 'json' && prev !== 'json') {
        // 切到 JSON 时自动按当前表单回填
        syncInvokeJsonFromForm(true)
      }
    },
  )

  watch(
    [
      mode,
      readPropertyIds,
      writePropertyId,
      writeValue,
      functionId,
      invokeInputMode,
      invokeFormValues,
      invokeJsonText,
      currentDeviceId,
    ],
    () => {
      saveMemoryForCurrentDevice()
    },
    { deep: true },
  )

  async function onRead() {
    if (!readPropertyIds.value.length) return
    const requestDeviceId = currentDeviceId.value
    if (!requestDeviceId) return
    const requestSequence = ++commandSequence
    const isCurrent = () => requestSequence === commandSequence && currentDeviceId.value === requestDeviceId
    loading.value = true
    try {
      const resp: any = await sendDeviceMessage(requestDeviceId, {
        deviceId: requestDeviceId,
        messageType: 'READ_PROPERTY',
        properties: [...readPropertyIds.value],
      })
      if (!isCurrent()) return
      if (isDeviceMessageResponseSuccessful(resp)) {
        onlyMessage($t('InstanceDeviceAccess.traceDebug.success'))
      }
      setInvokeResult(resp)
    } finally {
      if (isCurrent()) loading.value = false
    }
  }

  async function onWrite() {
    if (!writePropertyId.value) return
    const requestDeviceId = currentDeviceId.value
    if (!requestDeviceId) return
    const requestSequence = ++commandSequence
    const isCurrent = () => requestSequence === commandSequence && currentDeviceId.value === requestDeviceId
    loading.value = true
    try {
      const resp: any = await sendDeviceMessage(requestDeviceId, {
        deviceId: requestDeviceId,
        messageType: 'WRITE_PROPERTY',
        properties: {
          [writePropertyId.value]: toRaw(writeValue.value),
        },
      })
      if (!isCurrent()) return
      if (isDeviceMessageResponseSuccessful(resp)) {
        onlyMessage($t('InstanceDeviceAccess.traceDebug.success'))
      }
      setInvokeResult(resp)
    } finally {
      if (isCurrent()) loading.value = false
    }
  }

  async function onInvoke() {
    if (!functionId.value) return
    const requestDeviceId = currentDeviceId.value
    if (!requestDeviceId) return
    let obj: Record<string, any> = {}
    if (invokeInputMode.value === 'json') {
      const text = (invokeJsonText.value || '').trim()
      if (text) {
        try {
          const parsed = JSON.parse(text)
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            message.error($t('InstanceDeviceAccess.traceDebug.jsonInputInvalid'))
            return
          }
          obj = parsed as Record<string, any>
        } catch {
          message.error($t('InstanceDeviceAccess.traceDebug.jsonInputInvalid'))
          return
        }
      }
    } else {
      for (const input of invokeInputDefs.value || []) {
        const v = invokeFormValues.value?.[input.id]
        if (input?.expands?.required && (v === undefined || v === null || v === '')) {
          message.error(`${$t('Function.index.125063-7')}: ${input.name || input.id}`)
          return
        }
      }
      obj = buildInvokePayloadFromForm(false)
    }
    const requestSequence = ++commandSequence
    const isCurrent = () => requestSequence === commandSequence && currentDeviceId.value === requestDeviceId
    loading.value = true
    try {
      const resp: any = await sendDeviceMessage(requestDeviceId, {
        deviceId: requestDeviceId,
        messageType: 'INVOKE_FUNCTION',
        functionId: functionId.value,
        inputs: { ...obj },
      })
      if (!isCurrent()) return
      if (isDeviceMessageResponseSuccessful(resp)) {
        onlyMessage($t('InstanceDeviceAccess.traceDebug.success'))
      }
      setInvokeResult(resp)
    } finally {
      if (isCurrent()) loading.value = false
    }
  }

  return {
    $t, mode, loading, readPropertyIds, writePropertyId, writeValue, functionId,
    invokeInputMode, invokeFormValues, invokeJsonText, invokeResult, isOnline, modeOptions,
    readPropertyOptions, writePropertyOptions, functionOptions, invokeModeOptions,
    invokeInputDefs, selectedWriteProperty, writeValueType, writeValueOptions,
    getValueOptions, hasAnyCapability, filterPropertyOption, onWritePropertyChange,
    onFunctionChange, onRead, onWrite, onInvoke,
  }
}
