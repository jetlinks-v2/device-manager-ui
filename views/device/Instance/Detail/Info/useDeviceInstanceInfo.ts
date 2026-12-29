import { computed, onScopeDispose, ref } from 'vue'
import { useInstanceStore } from '../../../../../store/instance'
import type { DeviceFormData } from '../../Save/useDeviceForm'
import dayjs from 'dayjs'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'

/** 设备信息编辑成功后刷新一次详情，再刷新身份组件，不增加延迟定时器。 */
export function useDeviceInstanceInfo() {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore()
  const visible = ref(false), principalRef = ref<{ refresh: () => void }>()
  let disposed = false
  const editableDevice = computed<Partial<DeviceFormData>>(() => ({ ...instanceStore.current,
    configuration: { ...instanceStore.current.configuration, type: typeof instanceStore.current.configuration?.type === 'string' ? instanceStore.current.configuration.type : 'local' } }))
  const firmwareVersion = computed(() => {
    const current = instanceStore.current
    const firmware = 'firmwareInfo' in current ? current.firmwareInfo : undefined
    return firmware && typeof firmware === 'object' && 'version' in firmware ? String(firmware.version || '--') : '--'
  })
  async function saveBtn() {
    const id = instanceStore.current?.id
    visible.value = false
    try {
      if (id) await Promise.resolve(instanceStore.refresh(id))
      if (!disposed && id === instanceStore.current?.id) principalRef.value?.refresh()
    } catch { if (!disposed) onlyMessage($t('Product.directory.loadFailed'), 'error') }
  }
  function handleConfigSaved() { principalRef.value?.refresh() }
  onScopeDispose(() => { disposed = true })
  return { dayjs, $t, visible, instanceStore, principalRef, editableDevice, firmwareVersion, saveBtn, handleConfigSaved }
}
