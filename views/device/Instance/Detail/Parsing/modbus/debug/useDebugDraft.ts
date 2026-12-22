import type { ModbusDebugPersistPayload, ModbusMappingProps } from '../types'
import { nextTick, watch, onScopeDispose } from 'vue'
import type { MappingConfiguration } from '../mapping/useMappingConfiguration'
import type { DebugState } from './useDebugState'
import type { DecodeSimulation } from './useDecodeSimulation'

/**
 * 本地草稿仅保存输入，不保存调试结果，也不请求后端。工作区停用、切换或销毁前取消计时并按原键落盘，
 * 恢复期间屏蔽防抖写入。新目标没有有效缓存时也要清空上一份输入，防止报文跨设备回显。
 */
export function useDebugDraft(
  props: ModbusMappingProps,
  mappingConfiguration: Pick<MappingConfiguration, 'instanceStore' | 'thingId'>,
  debugState: Pick<
    DebugState,
    | 'decodePayload'
    | 'decodeSimAddressStr'
    | 'decodePduCoilBase'
    | 'encodeInputs'
    | 'encodeDebugMode'
    | 'readEncodeProps'
  >,
  decodeSimulation: Pick<DecodeSimulation, 'regenerateDecodeSimFrame'>
) {
  const { instanceStore } = mappingConfiguration
  const { decodePayload, decodeSimAddressStr, decodePduCoilBase, encodeInputs, encodeDebugMode, readEncodeProps } =
    debugState
  const { regenerateDecodeSimFrame } = decodeSimulation

  // ==================== 调试区草稿 localStorage（按设备区分） ====================
  const DEBUG_PERSIST_VERSION = 3 as const

  function modbusDebugStorageKey(): string {
    if (props.target === 'product') return `jetlinks-ui:modbus-mapping-debug:v${DEBUG_PERSIST_VERSION}:product:${mappingConfiguration.thingId.value}`
    const id = props.thingId || instanceStore.current?.id || 'default'
    return `jetlinks-ui:modbus-mapping-debug:v${DEBUG_PERSIST_VERSION}:${id}`
  }

  let modbusDebugRestoring = false
  let draftKey: string | undefined
  let restoreVersion = 0

  let modbusDebugPersistTimer: ReturnType<typeof setTimeout> | null = null

  let decodeSimDebounceTimer: ReturnType<typeof setTimeout> | null = null

  function restoreModbusDebugDraft() {
    stopDebugDraftTimers()
    if (draftKey && draftKey !== modbusDebugStorageKey()) persistModbusDebugDraft()
    draftKey = modbusDebugStorageKey()
    modbusDebugRestoring = true
    decodePayload.value = ''
    decodeSimAddressStr.value = ''
    decodePduCoilBase.value = 0
    encodeInputs.value = [{ property: '', value: '' }]
    encodeDebugMode.value = 'write'
    readEncodeProps.value = []
    try {
      if (typeof localStorage === 'undefined') return
      const raw = localStorage.getItem(draftKey)
      if (!raw) return
      const data = JSON.parse(raw) as ModbusDebugPersistPayload & {
        v?: number
      }
      if ((data.v !== 2 && data.v !== 3) || typeof data.decodePayload !== 'string') return
      decodePayload.value = data.decodePayload
      decodeSimAddressStr.value =
        data.v === 3 && typeof data.decodeSimAddressStr === 'string' ? data.decodeSimAddressStr : ''
      decodePduCoilBase.value =
        typeof data.decodePduCoilBase === 'number' && !Number.isNaN(data.decodePduCoilBase)
          ? Math.max(0, Math.min(65535, Math.floor(data.decodePduCoilBase)))
          : 0
      if (Array.isArray(data.encodeInputs) && data.encodeInputs.length > 0) {
        encodeInputs.value = data.encodeInputs.map((row) => ({
          property: typeof row?.property === 'string' ? row.property : '',
          value: typeof row?.value === 'string' ? row.value : ''
        }))
      } else {
        encodeInputs.value = [{ property: '', value: '' }]
      }
      encodeDebugMode.value =
        data.encodeDebugMode === 'read' || data.encodeDebugMode === 'write' ? data.encodeDebugMode : 'write'
      readEncodeProps.value = Array.isArray(data.readEncodeProps)
        ? data.readEncodeProps.filter((x) => typeof x === 'string' && x.trim())
        : []
    } catch {
      // 浏览器禁用存储或历史草稿损坏时，保留本次会话的空白输入。
    } finally {
      const restored = ++restoreVersion
      nextTick(() => {
        if (restored !== restoreVersion) return
        modbusDebugRestoring = false
        regenerateDecodeSimFrame()
      })
    }
  }

  function persistModbusDebugDraft() {
    if (typeof localStorage === 'undefined' || modbusDebugRestoring) return
    try {
      const payload: ModbusDebugPersistPayload = {
        v: DEBUG_PERSIST_VERSION,
        decodePayload: decodePayload.value,
        decodeSimAddressStr: decodeSimAddressStr.value,
        decodePduCoilBase: decodePduCoilBase.value,
        encodeInputs: encodeInputs.value.map((r) => ({
          property: r.property ?? '',
          value: r.value ?? ''
        })),
        encodeDebugMode: encodeDebugMode.value,
        readEncodeProps: [...readEncodeProps.value]
      }
      localStorage.setItem(draftKey ?? modbusDebugStorageKey(), JSON.stringify(payload))
    } catch {
      /* 配额或其它限制 */
    }
  }

  function schedulePersistModbusDebugDraft() {
    if (modbusDebugRestoring) return
    if (modbusDebugPersistTimer) clearTimeout(modbusDebugPersistTimer)
    modbusDebugPersistTimer = setTimeout(() => {
      modbusDebugPersistTimer = null
      persistModbusDebugDraft()
    }, 400)
  }

  watch(decodePayload, schedulePersistModbusDebugDraft)

  watch(decodePduCoilBase, schedulePersistModbusDebugDraft)

  watch(decodeSimAddressStr, () => {
    schedulePersistModbusDebugDraft()
    if (modbusDebugRestoring) return
    if (decodeSimDebounceTimer) clearTimeout(decodeSimDebounceTimer)
    decodeSimDebounceTimer = setTimeout(() => {
      decodeSimDebounceTimer = null
      regenerateDecodeSimFrame()
    }, 380)
  })

  watch(encodeInputs, schedulePersistModbusDebugDraft, { deep: true })

  watch(encodeDebugMode, schedulePersistModbusDebugDraft)

  watch(readEncodeProps, schedulePersistModbusDebugDraft, { deep: true })

  function stopDebugDraftTimers() {
    if (modbusDebugPersistTimer) {
      clearTimeout(modbusDebugPersistTimer)
      modbusDebugPersistTimer = null
    }
    if (decodeSimDebounceTimer) {
      clearTimeout(decodeSimDebounceTimer)
      decodeSimDebounceTimer = null
    }
  }

  onScopeDispose(() => {
    restoreVersion++
    stopDebugDraftTimers()
  })

  return {
    DEBUG_PERSIST_VERSION,
    modbusDebugStorageKey,
    restoreModbusDebugDraft,
    persistModbusDebugDraft,
    schedulePersistModbusDebugDraft,
    stopDebugDraftTimers
  }
}
export type DebugDraft = ReturnType<typeof useDebugDraft>
