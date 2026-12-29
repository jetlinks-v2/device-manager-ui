import type { ModbusParseView, ModbusTranslate } from '../types'
import { computed, watch, getCurrentInstance, onActivated, onDeactivated, onScopeDispose } from 'vue'
import { testCode } from '@device-manager-ui/api/instance'
import type { PayloadHelpers } from '../protocol/payload'
import type { DebugState } from './useDebugState'
import type { FrameHelpers } from '../protocol/frames'
import type { MappingConfiguration } from '../mapping/useMappingConfiguration'

/**
 * 解码会话写入解码结果和忙碌标记。报文、基址、链路或映射变化即令旧结果失效，防抖后只发送完整帧。
 * 作用域结束时取消计时和回写。停用期间不发请求，恢复只补被打断或输入已变化的解码。
 */
export function useDecode(
  translate: ModbusTranslate,
  payloadHelpers: Pick<PayloadHelpers, 'normalizeDecodeInput'>,
  debugState: Pick<DebugState, 'decodePayload' | 'decodeResult' | 'decoding' | 'decodePduCoilBase'>,
  frameHelpers: Pick<FrameHelpers, 'parseModbusPayload'>,
  mappingConfiguration: Pick<MappingConfiguration, 'modbusLinkType' | 'configObject' | 'mappings'>
) {
  const { normalizeDecodeInput } = payloadHelpers
  const { decodePayload, decodeResult, decoding, decodePduCoilBase } = debugState
  const { parseModbusPayload } = frameHelpers
  const { modbusLinkType, configObject, mappings } = mappingConfiguration

  const decodeInputNormalized = computed(() => normalizeDecodeInput(decodePayload.value))

  const decodeFrameAnalysis = computed((): ModbusParseView | null => {
    const n = decodeInputNormalized.value
    if (n.parseError || !n.bytes.length) return null
    return parseModbusPayload(n.bytes, modbusLinkType.value)
  })

  // ==================== Debug: Decode ====================
  let autoDecodeDebounceTimer: ReturnType<typeof setTimeout> | null = null
  let decodeRequest = 0
  let active = true
  let needsDecode = false

  /** 原始数据或映射变化时：在可识别为完整 Modbus 帧且已配置映射时自动调用解码 */
  async function tryAutoDecode() {
    const request = ++decodeRequest
    const raw = decodePayload.value.trim()
    const n = normalizeDecodeInput(raw)
    if (n.parseError || !n.bytes.length) {
      decodeResult.value = null
      return
    }
    if (!decodeFrameAnalysis.value) {
      decodeResult.value = null
      return
    }
    if (!configObject.value) {
      decodeResult.value = null
      return
    }
    decoding.value = true
    decodeResult.value = null
    try {
      const res: any = await testCode({
        provider: 'modbus',
        configuration: { mapping: configObject.value },
        payload: n.hexForApi
      })
      if (res.status !== 200) throw new Error('Decode request failed')
      if (request === decodeRequest) {
        decodeResult.value = res.result
      }
    } catch {
      if (request === decodeRequest) decodeResult.value = { success: false, reason: translate('deviceDetailOptimization.debugRequestFailed') }
    } finally {
      if (request === decodeRequest) decoding.value = false
    }
  }

  function scheduleAutoDecode() {
    decodeRequest++
    decoding.value = false
    decodeResult.value = null
    if (!active) {
      needsDecode = true
      return
    }
    if (autoDecodeDebounceTimer) clearTimeout(autoDecodeDebounceTimer)
    autoDecodeDebounceTimer = setTimeout(() => {
      autoDecodeDebounceTimer = null
      void tryAutoDecode()
    }, 420)
  }

  watch(decodePayload, scheduleAutoDecode, { flush: 'sync' })

  watch(decodePduCoilBase, scheduleAutoDecode, { flush: 'sync' })
  watch(modbusLinkType, scheduleAutoDecode, { flush: 'sync' })

  watch(
    () => mappings.value,
    () => scheduleAutoDecode(),
    { deep: true, flush: 'sync' }
  )
  function stopAutoDecodeTimer() {
    decodeRequest++
    decoding.value = false
    if (autoDecodeDebounceTimer) {
      clearTimeout(autoDecodeDebounceTimer)
      autoDecodeDebounceTimer = null
    }
  }
  if (getCurrentInstance()) {
    onDeactivated(() => {
      active = false
      needsDecode = decoding.value || autoDecodeDebounceTimer != null
      stopAutoDecodeTimer()
    })
    onActivated(() => {
      active = true
      if (needsDecode) scheduleAutoDecode()
      needsDecode = false
    })
  }
  onScopeDispose(stopAutoDecodeTimer)

  return { decodeInputNormalized, decodeFrameAnalysis, tryAutoDecode, scheduleAutoDecode, stopAutoDecodeTimer }
}
export type Decode = ReturnType<typeof useDecode>
