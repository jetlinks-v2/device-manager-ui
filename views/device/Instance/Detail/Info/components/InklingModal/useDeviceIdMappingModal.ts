import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { savePluginData } from '../../../../../../../api/link/plugin'

interface MappingModalProps {
  id?: string
  accessId?: string
  internalId?: string
  pluginId?: string
}

/**
 * 弹窗持有单选草稿、保存锁和错误，只有确认才写入。切目标、外部初值变化、取消或停用都废弃回执。
 * 恢复时沿用已保存 ID，不重发请求；卸载释放锁并永久拒收迟到结果。失效无法撤销服务端已收到的写入。
 */
export function useDeviceIdMappingModal(
  props: MappingModalProps,
  submit: (externalId: string) => void,
  cancel: () => void,
) {
  const route = useRoute()
  const { t } = useI18n()
  const internalId = computed(() => props.internalId ?? String(route.params.id ?? route.params.deviceId ?? ''))
  const checkKey = ref(props.id)
  const loading = ref(false)
  const saveError = ref('')
  let active = true
  let disposed = false
  let version = 0
  const targetKey = () => JSON.stringify([props.accessId, internalId.value, props.pluginId, props.id])

  function resetDraft() {
    version++
    loading.value = false
    saveError.value = ''
    checkKey.value = props.id
  }

  watch(targetKey, resetDraft, { flush: 'sync' })
  function handleCancel() {
    resetDraft()
    cancel()
  }
  onDeactivated(() => {
    active = false
    resetDraft()
  })
  onActivated(() => { active = true })
  onScopeDispose(() => {
    disposed = true
    resetDraft()
  })

  async function handleOk() {
    if (loading.value || !active || disposed || !props.accessId || !internalId.value) return
    const externalId = checkKey.value
    if (!externalId) {
      onlyMessage(t('InklingModal.index.380043-1'), 'error')
      return
    }
    const key = targetKey()
    const request = ++version
    const current = () => active && !disposed && request === version && key === targetKey()
    loading.value = true
    saveError.value = ''
    try {
      // PATCH 以 text/plain 原样传输外部 ID，不能数值化长 ID 或用通道 ID 替代接入 ID。
      const res = await savePluginData('device', props.accessId, internalId.value, externalId)
      if (!current()) return
      if (!res.success) saveError.value = t('ThingModelEditor.saveFailed')
      else if (checkKey.value === externalId) submit(externalId)
    } catch {
      if (current()) saveError.value = t('ThingModelEditor.saveFailed')
    } finally {
      // 同一设备也能取消后立即重开，只有发起本次请求的会话可以解锁。
      if (current()) loading.value = false
    }
  }

  return { internalId, checkKey, loading, saveError, handleOk, handleCancel }
}
