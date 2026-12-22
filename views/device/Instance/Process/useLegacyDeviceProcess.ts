import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceQueryTerm } from '../../../../api/device'
import { useDeviceBatchOperation } from '../../list/hooks/useDeviceBatchOperation'
export interface LegacyProcessProps { api: string; type: string; data: { terms?: DeviceQueryTerm[] } }

/** 旧批处理弹窗继续适配原流地址与事件协议。 */
export function useLegacyDeviceProcess(props: LegacyProcessProps, emit: (event: 'close' | 'save') => void) {
  const { t } = useI18n(), operation = useDeviceBatchOperation(() => emit('save'))
  watch(() => props.api, api => { if (api) operation.open({ action: props.type === 'active' ? 'enable' : 'sync', terms: props.data.terms ?? [], scopeLabel: t('DeviceBatch.currentQuery'), streamUrl: api }, true) }, { immediate: true })
  watch(operation.model, (value, previous) => { if (!value && previous) emit('close') })
  return operation
}
