import type { ModbusParseView, ModbusTranslate } from '../types'
import { computed, watch, getCurrentInstance, onDeactivated, onScopeDispose } from 'vue'
import { message } from 'ant-design-vue'
import { encodeTest } from '@device-manager-ui/api/instance'
import type { DebugState } from './useDebugState'
import type { MappingConfiguration } from '../mapping/useMappingConfiguration'
import type { PayloadHelpers } from '../protocol/payload'
import type { FrameHelpers } from '../protocol/frames'

/**
 * 只有用户点击生成才提交读写模拟。编码会话持有本次结果，输入、模式、映射变化即清空结果并解除旧锁。
 * 停用和卸载时丢弃未完成请求，保留已填输入。恢复页面不自动重发模拟。
 */
export function useEncode(
  translate: ModbusTranslate,
  debugState: Pick<DebugState, 'encodeResult' | 'encodeInputs' | 'encodeDebugMode' | 'readEncodeProps' | 'encoding'>,
  mappingConfiguration: Pick<MappingConfiguration, 'modbusLinkType' | 'configObject'>,
  payloadHelpers: Pick<PayloadHelpers, 'hexLineToBytes' | 'bytesToHexSpaced'>,
  frameHelpers: Pick<FrameHelpers, 'splitEncodePayloadToWireSegments' | 'parseEncodeDownlinkFrame'>
) {
  const { encodeResult, encodeInputs, encodeDebugMode, readEncodeProps, encoding } = debugState
  const { modbusLinkType, configObject } = mappingConfiguration
  const { hexLineToBytes, bytesToHexSpaced } = payloadHelpers
  const { splitEncodePayloadToWireSegments, parseEncodeDownlinkFrame } = frameHelpers
  let encodeRequest = 0
  function cancelEncode() {
    encodeRequest++
    encoding.value = false
  }
  watch([configObject, encodeInputs, encodeDebugMode, readEncodeProps], () => {
    cancelEncode()
    encodeResult.value = null
  }, { deep: true, flush: 'sync' })
  if (getCurrentInstance()) onDeactivated(cancelEncode)
  onScopeDispose(cancelEncode)

  /** 编码调试：将接口返回的连续 Hex（可能含多帧拼接）拆段后逐段解析 */
  const encodeDebugSegments = computed(
    (): {
      hex: string
      analysis: ModbusParseView | null
    }[] => {
      const r = encodeResult.value
      if (!r?.success || !Array.isArray(r.frames)) return []
      const link = modbusLinkType.value
      const allBytes = r.frames.flatMap((fr: string) => hexLineToBytes(String(fr ?? '')))
      if (allBytes.length < 2) return []
      const wireChunks = splitEncodePayloadToWireSegments(allBytes, link)
      return wireChunks.map((seg) => ({
        hex: bytesToHexSpaced(seg),
        analysis: parseEncodeDownlinkFrame(seg, link)
      }))
    }
  )

  // ==================== Debug: Encode ====================
  const addEncodeInput = () => {
    encodeInputs.value.push({ property: '', value: '' })
  }

  const removeEncodeInput = (idx: number) => {
    encodeInputs.value.splice(idx, 1)
  }

  const runEncode = async () => {
    if (!configObject.value) {
      message.warning(translate('ModbusMapping.feedback.mappingRequired'))
      return
    }
    let command: { messageType: string; properties: string[] | Record<string, unknown> }
    if (encodeDebugMode.value === 'read') {
      const props = readEncodeProps.value.map((s) => String(s).trim()).filter(Boolean)
      if (!props.length) {
        message.warning(translate('ModbusMapping.validation.readProperties'))
        return
      }
      command = { messageType: 'READ_PROPERTY', properties: props }
    } else {
      const valid = encodeInputs.value.filter((i) => i.property)
      if (!valid.length) {
        message.warning(translate('ModbusMapping.validation.property'))
        return
      }
      const properties: Record<string, unknown> = {}
      valid.forEach((item) => {
        const num = parseFloat(item.value)
        properties[item.property] = isNaN(num) ? item.value : num
      })
      command = { messageType: 'WRITE_PROPERTY', properties }
    }
    const request = ++encodeRequest
    encoding.value = true
    encodeResult.value = null
    try {
      const res: any = await encodeTest({
        provider: 'modbus',
        configuration: { mapping: configObject.value },
        message: command
      })
      if (res.status !== 200) throw new Error('Encode request failed')
      if (request === encodeRequest) {
        encodeResult.value = res.result
      }
    } catch {
      if (request === encodeRequest) encodeResult.value = { success: false, reason: translate('deviceDetailOptimization.debugRequestFailed') }
    } finally {
      if (request === encodeRequest) encoding.value = false
    }
  }
  return { encodeDebugSegments, addEncodeInput, removeEncodeInput, runEncode }
}
export type Encode = ReturnType<typeof useEncode>
