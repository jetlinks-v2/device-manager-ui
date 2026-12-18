import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import { computed, ref, toRaw, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { formatApiTime, iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import type { TraceProps } from './iotDeviceTrace.types'
import { isDeviceMessageResponseSuccessful } from '../../../../../utils/deviceMessageResult'
import { useIotDeviceTraceDebugDraft } from './useIotDeviceTraceDebugDraft'

/** useIotDeviceTraceDebug 管理独立的设备调试状态。 */
export function useIotDeviceTraceDebug(props: Readonly<TraceProps>) {
  const draft = useIotDeviceTraceDebugDraft(props)
  const {
    mode,
    isOnline,
    readPropertyIds,
    writePropertyId,
    writeValue,
    functionId,
    invokeInputMode,
    invokeJsonText,
    writeValueType,
    buildInvokePayloadFromForm,
  } = draft
  const { t: $t } = useI18n()
  const request = useDeviceRequestSession(() => $t('IotDeviceDetail.trace.sendFailed'))
  const { loading, error } = request
  const invokeResult = ref<{ success: boolean; time: string; messageId?: string; payload: string } | null>(null)
  const canSend = computed(() => {
    if (!isOnline.value) return false
    if (loading.value) return false
    if (mode.value === 'read') return readPropertyIds.value.length > 0
    if (mode.value === 'write') return Boolean(writePropertyId.value)
    return Boolean(functionId.value)
  })
  function normalizeMessageId(value: unknown) {
    return String(value ?? '').trim()
  }
  function extractResponseMessageId(response: { result?: Array<{ messageId?: unknown }> } | undefined) {
    const messageId = normalizeMessageId(response?.result?.[0]?.messageId)
    return messageId || undefined
  }
  function safePayloadText(resp: { result?: unknown; data?: unknown }) {
    const payload = resp?.result ?? resp?.data ?? resp
    if (payload == null) return ''
    if (typeof payload === 'string') return payload
    try {
      return JSON.stringify(payload, null, 2)
    } catch {
      return String(payload)
    }
  }
  async function send() {
    if (!canSend.value) return
    let data: Record<string, unknown>
    try {
      if (mode.value === 'read') {
        data = {
          deviceId: props.device.id,
          messageType: 'READ_PROPERTY',
          properties: [...readPropertyIds.value],
        }
      } else if (mode.value === 'write') {
        if (!writePropertyId.value) return
        let nextValue = toRaw(writeValue.value)
        if ((writeValueType.value === 'object' || writeValueType.value === 'array') && typeof nextValue === 'string') {
          nextValue = JSON.parse(nextValue)
        }
        data = {
          deviceId: props.device.id,
          messageType: 'WRITE_PROPERTY',
          properties: {
            [writePropertyId.value]: nextValue,
          },
        }
      } else {
        if (!functionId.value) return
        const inputs =
          invokeInputMode.value === 'json'
            ? JSON.parse(invokeJsonText.value.trim() || '{}')
            : buildInvokePayloadFromForm()
        data = {
          deviceId: props.device.id,
          messageType: 'INVOKE_FUNCTION',
          functionId: functionId.value,
          inputs,
        }
      }
    } catch {
      message.error($t('IotDeviceDetail.trace.invalidJson'))
      return
    }

    const id = props.device.id
    await request.run<{ result?: Array<{ messageId?: unknown }>; success?: boolean; status?: number }>(
      () => iotDeviceDetailRealApi.sendDeviceMessage(id, data),
      (resp) => {
        const success = isDeviceMessageResponseSuccessful(resp)
        if (success) message.success($t('IotDeviceDetail.trace.sendSuccess'))
        invokeResult.value = {
          success,
          time: formatTime(Date.now()),
          messageId: extractResponseMessageId(resp),
          payload: safePayloadText(resp),
        }
      },
    )
  }
  function formatTime(value: unknown) {
    return formatApiTime(value, '-')
  }

  watch(
    () => props.device.id,
    () => {
      request.invalidate()
      invokeResult.value = null
    },
    { flush: 'sync' },
  )
  return { ...draft, error, $t, loading, canSend, invokeResult, send }
}
