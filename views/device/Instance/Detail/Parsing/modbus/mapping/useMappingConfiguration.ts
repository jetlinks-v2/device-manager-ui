import type { DeviceCodecSnapshot, ModbusSimpleMapping, ThingMetadataProperty, ModbusMappingProps, ModbusTranslate } from '../types'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { useProductStore } from '@device-manager-ui/store/product'
import { ref, computed, watch, onScopeDispose } from 'vue'
import { deviceCode, saveDeviceCode, productCode, saveProductCode } from '@device-manager-ui/api/instance'
import { message } from 'ant-design-vue'
import type { AddressHelpers } from '../protocol/address'
import type { LayoutHelpers } from '../protocol/layout'
import type { CodecHelpers } from '../protocol/codecs'
import type { MappingRules } from '../protocol/mapping'

/**
 * 配置会话持有当前映射和已保存快照。工作区挂载、切换目标或重试时读配置，只有明确保存才提交。
 * 停用只取消未完成的读取。已发送的保存仍锁定同一目标，切换目标或卸载才作废，A → B → A 也不例外。
 * 保存只确认发出时的副本，等待期间的后续编辑仍属未保存草稿。
 */
export function useMappingConfiguration(
  translate: ModbusTranslate,
  props: ModbusMappingProps,
  addressHelpers: Pick<AddressHelpers, 'doParseRegisterStr' | 'ZONE_INFO'>,
  layoutHelpers: Pick<
    LayoutHelpers,
    'layoutWordCountForSave' | 'layoutLogicalToBackend' | 'normalizeLayoutToLogical' | 'layoutWordCountFromRegisterReg'
  >,
  codecHelpers: Pick<CodecHelpers, 'normalizeCodecId'>,
  mappingRules: Pick<MappingRules, 'toFiniteNumberOr' | 'autoFillLayout'>
) {
  const { doParseRegisterStr, ZONE_INFO } = addressHelpers
  const { layoutWordCountForSave, layoutLogicalToBackend, normalizeLayoutToLogical, layoutWordCountFromRegisterReg } =
    layoutHelpers
  const { normalizeCodecId } = codecHelpers
  const { toFiniteNumberOr, autoFillLayout } = mappingRules

  const instanceStore = useInstanceStore()
  const productStore = useProductStore()
  const productTarget = computed(() => props.target === 'product')
  const productId = computed(() => props.productId || (productTarget.value ? productStore.current?.id : instanceStore.current?.productId))
  const thingId = computed(() => productTarget.value ? productId.value : props.thingId || instanceStore.current?.id)
  const scopeKey = computed(() => `${props.target || 'device'}:${productId.value}:${thingId.value}`)
  let loadRequest = 0
  let saveRequest = 0

  // ==================== State ====================
  /** 与后端 ModbusThingsMapping.modbusLinkType 一致 */
  const modbusLinkType = ref<'PDU' | 'TCP' | 'RTU'>('PDU')

  const mappings = ref<ModbusSimpleMapping[]>([])

  const loading = ref(false)
  const failed = ref(false)
  const acceptedCodec = ref<{ provider: string; configuration: Record<string, any> }>()

  const saving = ref(false)
  const inherited = ref(false)
  const snapshot = () => JSON.stringify({ mappings: mappings.value, modbusLinkType: modbusLinkType.value })
  const savedSnapshot = ref(snapshot())
  function invalidate() {
    cancelLoad()
    saveRequest++
    saving.value = false
  }
  watch(scopeKey, () => {
    invalidate()
    inherited.value = false
    acceptedCodec.value = undefined
    failed.value = false
    mappings.value = []
    modbusLinkType.value = 'PDU'
    savedSnapshot.value = snapshot()
  }, { flush: 'sync' })
  onScopeDispose(invalidate)

  const isDirty = computed(() => !loading.value && snapshot() !== savedSnapshot.value)
  const saveDisabled = computed(() => saving.value || loading.value || failed.value || (inherited.value && !isDirty.value))
  function discardChanges() {
    const saved = JSON.parse(savedSnapshot.value)
    mappings.value = saved.mappings
    modbusLinkType.value = saved.modbusLinkType
  }

  const metadataProperties = computed(() => {
    const meta = productTarget.value ? productStore.current?.metadata : instanceStore.current?.metadata
    if (!meta) return []
    try {
      const parsed = typeof meta === 'string' ? JSON.parse(meta) : meta
      return (parsed.properties || []) as ThingMetadataProperty[]
    } catch {
      return []
    }
  })

  // 与后端 ModbusThingsMapping 一致：仅 thingId + properties（寄存器定义内嵌在每条 property.register）
  const configObject = computed(() => {
    if (!mappings.value.length) return null
    const regMap = new Map<string, any>()
    mappings.value.forEach((m) => {
      const parsed = doParseRegisterStr(m.registerStr)
      if (parsed) {
        const key = `${parsed.slaveId}_${parsed.type}_${parsed.address}`
        const existing = regMap.get(key)
        const zi = ZONE_INFO.value[parsed.type]
        const isWordBitSlice = zi?.addressing === 'word' && parsed.bitIndex !== undefined
        const layoutWc = layoutWordCountForSave(parsed)
        // 字内按位：不配置布局 UI，保存时固定单字大端 AB（与 JetLinks 字内取位一致）
        const layout = isWordBitSlice
          ? 'AB'
          : layoutLogicalToBackend(normalizeLayoutToLogical(m.layout, layoutWc), layoutWc)
        if (!existing || parsed.count > (existing.registerCount || 0)) {
          const sfFallback = existing ? existing.scaleFactor : 1
          const scFallback = existing ? existing.scale : -1
          regMap.set(key, {
            key: {
              slaveId: parsed.slaveId,
              address: parsed.address,
              type: parsed.type
            },
            registerCount: Math.max(parsed.count, existing ? existing.registerCount : 0),
            codec: normalizeCodecId(m.codec || (existing ? existing.codec : '')),
            layout,
            scaleFactor: toFiniteNumberOr(m.scaleFactor, sfFallback),
            scale: Math.round(toFiniteNumberOr(m.scale, scFallback))
          })
        }
      }
    })
    const propList: any[] = []
    mappings.value.forEach((m) => {
      const parsed = doParseRegisterStr(m.registerStr)
      if (parsed) {
        const key = `${parsed.slaveId}_${parsed.type}_${parsed.address}`
        const reg = regMap.get(key)
        const bitLen =
          parsed.bitIndex !== undefined
            ? typeof m.bitLength === 'number' && m.bitLength > 0
              ? Math.min(16, Math.floor(m.bitLength))
              : 1
            : null
        const row: Record<string, unknown> = {
          property: m.property,
          register: reg,
          elementIndex: parsed.elementIndex ?? null,
          bitIndex: parsed.bitIndex ?? null,
          bitLength: bitLen,
          readable: m.readable ?? true,
          writable: m.writable ?? true
        }
        if (parsed.type === 'HoldingRegisters' && parsed.bitIndex !== undefined && m.useMaskWrite === true) {
          row.useMaskWrite = true
        }
        propList.push(row)
      }
    })
    return {
      thingId: thingId.value,
      modbusLinkType: modbusLinkType.value,
      properties: propList
    }
  })

  // ==================== API: Load/Save ====================
  function normalizeModbusLinkType(v: unknown): 'PDU' | 'TCP' | 'RTU' {
    if (v === 'TCP' || v === 'RTU' || v === 'PDU') return v
    return 'PDU'
  }

  const reconstructMappings = (mapping: any): ModbusSimpleMapping[] => {
    const typeCodeMap: Record<string, number> = {
      HoldingRegisters: 3,
      InputRegisters: 4,
      Coils: 1,
      DiscreteInputs: 2
    }
    return (mapping.properties || []).map((prop: any) => {
      const reg = prop.register
      let registerStr = ''
      if (reg?.key) {
        const { slaveId, type, address } = reg.key
        const typeCode = typeCodeMap[type] || 3
        const count = reg.registerCount || 1
        registerStr = `${typeCode}_${address}`
        // 范围写法：count > 1 且非 bit 操作时使用 "fc_start-end"
        if (count > 1 && prop.bitIndex == null) {
          registerStr += `-${address + count - 1}`
        }
        if (prop.bitIndex != null) registerStr += `_${prop.bitIndex}`
        if (prop.elementIndex != null) registerStr += `@${prop.elementIndex}`
        if (slaveId && slaveId !== 1) registerStr = `${slaveId}:${registerStr}`
      }
      const metaProp = metadataProperties.value.find((p) => p.id === prop.property)
      const layoutWc = layoutWordCountFromRegisterReg(reg)
      return {
        property: prop.property ?? '',
        propertyName: metaProp?.name,
        propertyDataType: metaProp?.valueType?.type,
        registerStr,
        codec: normalizeCodecId(reg?.codec ?? ''),
        layout: normalizeLayoutToLogical(reg?.layout ?? '', layoutWc),
        scaleFactor: toFiniteNumberOr(reg?.scaleFactor, 1),
        scale: Math.round(toFiniteNumberOr(reg?.scale, -1)),
        bitLength: typeof prop.bitLength === 'number' && prop.bitLength > 0 ? prop.bitLength : undefined,
        useMaskWrite: prop.useMaskWrite === true,
        readable: prop.readable ?? true,
        writable: prop.writable ?? true
      }
    })
  }

  function cancelLoad() {
    loadRequest++
    loading.value = false
  }

  const loadConfig = async (source?: DeviceCodecSnapshot) => {
    const pId = productId.value
    const dId = thingId.value
    if (!pId || !dId || saving.value) return false
    const request = ++loadRequest
    const key = scopeKey.value
    loading.value = true
    failed.value = false
    try {
      // 接入页选解析器时已读过同一接口。产品页、历史详情和手动切回编辑器仍需自行读取。
      let codec: DeviceCodecSnapshot['codec']
      if (!productTarget.value && source?.thingId === dId && source.productId === pId) {
        codec = source.codec
      } else {
        const res = await (productTarget.value ? productCode(pId) : deviceCode(pId, dId))
        if (request !== loadRequest || key !== scopeKey.value) return false
        if (res.status !== 200) throw new Error('Failed to load Modbus mapping')
        codec = res.result ?? null
      }
      const mapping = codec?.provider === 'modbus' ? codec.configuration?.mapping : undefined
      const rows = mapping ? reconstructMappings(mapping) : []
      rows.forEach(row => autoFillLayout(row))
      modbusLinkType.value = normalizeModbusLinkType(
        mapping && typeof mapping === 'object' && 'modbusLinkType' in mapping ? mapping.modbusLinkType : undefined
      )
      mappings.value = rows
      inherited.value = !productTarget.value && codec?.provider === 'modbus' && !codec.deviceId
      savedSnapshot.value = snapshot()
      return true
    } catch {
      if (request === loadRequest && key === scopeKey.value) failed.value = true
      return false
    } finally {
      if (request === loadRequest) loading.value = false
    }
  }

  async function saveConfig(): Promise<boolean> {
    if (saveDisabled.value) return false
    const pId = productId.value
    const dId = thingId.value
    if (!pId || !dId) {
      message.error(translate('ModbusMapping.feedback.deviceMissing'))
      return false
    }
    if (!configObject.value) {
      message.warning(translate('ModbusMapping.feedback.mappingRequired'))
      return false
    }
    const request = ++saveRequest
    saving.value = true
    const submittedSnapshot = snapshot()
    const key = scopeKey.value
    const payload = JSON.parse(JSON.stringify({ provider: 'modbus', configuration: { mapping: configObject.value } }))
    try {
      const res: any = await (productTarget.value ? saveProductCode(pId, payload) : saveDeviceCode(pId, dId, payload))
      if (res.status === 200 && request === saveRequest && key === scopeKey.value) {
        savedSnapshot.value = submittedSnapshot
        inherited.value = false
        acceptedCodec.value = payload
        message.success(translate('ModbusMapping.feedback.saved'))
        return true
      }
      return false
    } catch {
      return false
    } finally {
      if (request === saveRequest) saving.value = false
    }
  }
  return {
    instanceStore,
    scopeKey,
    thingId,
    failed,
    acceptedCodec,
    modbusLinkType,
    mappings,
    loading,
    saving,
    metadataProperties,
    configObject,
    normalizeModbusLinkType,
    reconstructMappings,
    cancelLoad,
    loadConfig,
    saveConfig,
    saveDisabled,
    isDirty,
    discardChanges
  }
}
export type MappingConfiguration = ReturnType<typeof useMappingConfiguration>
