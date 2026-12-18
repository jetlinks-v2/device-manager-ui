import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { normalizeCodecSimulatorTransport, safeParseMetadata } from './composables/useCodecSimulator'
import type { MetadataModel, MetadataValueType, SimulationItem, SimulatorType } from './codecSimulatorTypes'
import './CodecSimulatorItem.less'

export type CodecSimulatorItemProps = {
  type: SimulatorType
  modelValue: SimulationItem
  metadata?: unknown
  productMetadata?: unknown
  transport?: string
}
export type CodecSimulatorItemEvents = {
  (e: 'update:modelValue', value: SimulationItem): void
  (e: 'delete'): void
  (e: 'send', value: SimulationItem): void
  (e: 'moveUp'): void
  (e: 'moveDown'): void
}

/** 管理CodecSimulatorItem的响应式展示状态与交互。 */
export function useCodecSimulatorItem(props: Readonly<CodecSimulatorItemProps>, emit: CodecSimulatorItemEvents) {
  const { t: $t } = useI18n()
  const itemActions = [
    {
      event: 'moveUp',
      icon: 'ArrowUpOutlined',
      label: 'InstanceDeviceAccess.codecDebug.moveUp',
      run: () => emit('moveUp'),
    },
    {
      event: 'moveDown',
      icon: 'ArrowDownOutlined',
      label: 'InstanceDeviceAccess.codecDebug.moveDown',
      run: () => emit('moveDown'),
    },
    {
      event: 'delete',
      icon: 'DeleteOutlined',
      label: 'InstanceDeviceAccess.codecDebug.deleteItem',
      run: () => emit('delete'),
    },
  ] as const
  const model = reactive<SimulationItem>({ ...props.modelValue, isExecuted: !!props.modelValue.result })
  const encodingOptions = [
    { label: 'Hex', value: 'Hex' },
    { label: 'JSON', value: 'JSON' },
    { label: 'Text', value: 'Text' },
  ]
  const qosOptions = [0, 1, 2].map((value) => ({ label: `QoS ${value}`, value }))
  const webSocketTypeOptions = computed(() => [
    { label: $t('InstanceDeviceAccess.codecDebug.webSocketText'), value: 'TEXT' },
    { label: $t('InstanceDeviceAccess.codecDebug.webSocketBinary'), value: 'BINARY' },
  ])
  const commandTypeOptions = computed(() => [
    { label: $t('InstanceDeviceAccess.codecDebug.readProperty'), value: 'read' },
    { label: $t('InstanceDeviceAccess.codecDebug.writeProperty'), value: 'write' },
    { label: $t('InstanceDeviceAccess.codecDebug.invokeFunction'), value: 'invoke' },
  ])
  const tableColumns = computed(() => [
    {
      title: $t('InstanceDeviceAccess.codecDebug.property'),
      dataIndex: 'property',
      key: 'property',
      width: 200,
      ellipsis: true,
    },
    { title: $t('InstanceDeviceAccess.codecDebug.value'), dataIndex: 'value', key: 'value' },
  ])
  const metadataModel = computed<MetadataModel>(() => {
    const deviceMetadata = safeParseMetadata(props.metadata)
    const hasDeviceModel = !!((deviceMetadata.properties?.length || 0) + (deviceMetadata.functions?.length || 0))
    return hasDeviceModel ? deviceMetadata : safeParseMetadata(props.productMetadata || '{}')
  })
  const getPropertyActionTypes = (item: any) => {
    if (Array.isArray(item.expands?.type)) return item.expands.type
    return item.expands?.type ? [item.expands.type] : []
  }
  const commandOptions = computed(() => {
    if (model.commandType === 'invoke') {
      return (metadataModel.value.functions || []).map((item) => ({
        label: `${item.name || item.id} (${item.id})`,
        value: item.id,
      }))
    }
    return (metadataModel.value.properties || [])
      .filter((item) => getPropertyActionTypes(item).includes(model.commandType))
      .map((item) => ({ label: `${item.name || item.id} (${item.id})`, value: item.id }))
  })
  const tableRows = ref<any[]>([])
  const transport = computed(() => normalizeCodecSimulatorTransport(props.transport))
  const isMqttTransport = computed(() => transport.value === 'MQTT')
  const isWebSocketTransport = computed(() => transport.value === 'WEBSOCKET')
  const isReadOnlyParam = computed(() => props.type === 'downlink' && model.commandType === 'read')
  const isDownlinkTableMode = computed(() => props.type === 'downlink' && !isReadOnlyParam.value)
  const byteCount = computed(() => new Blob([model.payload || '']).size)
  const targetResult = computed(
    () =>
      (props.type === 'downlink' ? formatHexText(model.result) : model.result) ||
      $t('InstanceDeviceAccess.codecDebug.waitingResult'),
  )
  const filterOption = (input: string, option: any) =>
    String(option?.label || '')
      .toLowerCase()
      .includes(input.toLowerCase())
  const normalizeItemType = (type?: string) => String(type || 'string').toLowerCase()
  const getValueTypeOptions = (valueType?: MetadataValueType) => {
    if (normalizeItemType(valueType?.type) === 'enum') {
      return (valueType?.elements || []).map((item) => ({
        label: item?.text ?? String(item?.value ?? ''),
        value: item?.value,
      }))
    }
    if (normalizeItemType(valueType?.type) === 'boolean') {
      return [
        { label: valueType?.falseText ?? 'false', value: valueType?.falseValue ?? false },
        { label: valueType?.trueText ?? 'true', value: valueType?.trueValue ?? true },
      ]
    }
    return []
  }
  const parseTextPayload = (payload: unknown) => {
    if (payload === undefined || payload === null) return undefined
    if (typeof payload === 'object') return payload
    try {
      return JSON.parse(String(payload).trim())
    } catch {
      return String(payload || '')
    }
  }
  const toPayloadText = (value: unknown) => (typeof value === 'object' ? JSON.stringify(value) : String(value ?? ''))
  const rebuildTableRows = () => {
    if (props.type !== 'downlink' || isReadOnlyParam.value) {
      tableRows.value = []
      return
    }
    const parsed = parseTextPayload(model.payload)
    if (model.commandType === 'write') {
      const property = (metadataModel.value.properties || []).find((item) => item.id === model.commandId)
      tableRows.value = [
        {
          key: model.commandId || 'property',
          property: model.commandId || '--',
          value: parsed,
          itemType: normalizeItemType(property?.valueType?.type),
          options: getValueTypeOptions(property?.valueType),
        },
      ]
      return
    }
    const inputs = (metadataModel.value.functions || []).find((item) => item.id === model.commandId)?.inputs || []
    const valueMap =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
    tableRows.value = inputs.map((input, index) => {
      const name = String(input?.id || input?.name || `arg${index + 1}`)
      return {
        key: `${name}-${index}`,
        property: name,
        value: valueMap[name],
        itemType: normalizeItemType(input?.valueType?.type),
        options: getValueTypeOptions(input?.valueType),
      }
    })
  }
  const syncPayloadFromTable = () => {
    if (props.type !== 'downlink') return
    if (model.commandType === 'write') {
      model.payload = toPayloadText(tableRows.value[0]?.value)
      return
    }
    const payload: Record<string, unknown> = {}
    tableRows.value.forEach((row) => {
      if (row.property) payload[row.property] = row.value
    })
    model.payload = Object.keys(payload).length ? JSON.stringify(payload) : ''
  }
  const onParamValueInput = (index: number, value: unknown) => {
    if (!tableRows.value[index]) return
    tableRows.value[index].value = value
    syncPayloadFromTable()
  }
  const onHexInput = (e: any) => {
    const clean = e.target.value.replace(/[^0-9a-fA-F]/g, '')
    model.payload = clean.replace(/(.{2})(?=.)/g, '$1 ').toUpperCase()
  }
  const formatHexText = (value: unknown) => {
    const pureHex = String(value || '')
      .trim()
      .replace(/\s+/g, '')
    return pureHex && !/[^0-9a-fA-F]/.test(pureHex)
      ? pureHex.replace(/(.{2})(?=.)/g, '$1 ').toUpperCase()
      : String(value || '')
  }
  const handleSend = () => {
    model.isExecuted = true
    emit('send', model)
  }
  watch(model, (val) => emit('update:modelValue', { ...val }), { deep: true })
  watch(
    () => [model.commandType, commandOptions.value],
    () => {
      if (props.type !== 'downlink') return
      const values = commandOptions.value.map((item) => item.value)
      if (!values.length) model.commandId = undefined
      else if (!model.commandId || !values.includes(model.commandId)) model.commandId = values[0]
    },
    { immediate: true, deep: true },
  )
  watch(() => [props.type, model.commandType, model.commandId, model.payload, metadataModel.value], rebuildTableRows, {
    immediate: true,
    deep: true,
  })
  return {
    $t,
    itemActions,
    model,
    encodingOptions,
    qosOptions,
    webSocketTypeOptions,
    commandTypeOptions,
    tableColumns,
    commandOptions,
    tableRows,
    isMqttTransport,
    isWebSocketTransport,
    isReadOnlyParam,
    isDownlinkTableMode,
    byteCount,
    targetResult,
    filterOption,
    onParamValueInput,
    onHexInput,
    handleSend,
  }
}
