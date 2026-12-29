import { onScopeDispose, ref, watch } from 'vue'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { getDevicePrincipal, resetDevicePrincipal, existsDevicePrincipalSupport } from '@device-manager-ui/api/instance'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import useClipboard from 'vue-clipboard3'

interface DevicePrincipalRecord {
  id: string
  deviceId: string
  metadata?: { name?: string; description?: string; type?: string }
  identity: { type: string; identifier: string; name?: string }
  credential: { type: string; content: { token?: string; username?: string; password?: string } }
}

/** 身份能力与凭据按设备加载，切换和销毁拒绝旧结果，并释放复制反馈的定时器。 */
export function useDevicePrincipal() {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore(), { toClipboard } = useClipboard()
  const principalList = ref<DevicePrincipalRecord[]>([]), copySuccessMap = ref<Record<string, boolean>>({})
  const supportPrincipal = ref<boolean | null>(null), loading = ref(false), failed = ref(false), resetting = ref(false)
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  let version = 0, disposed = false
  async function loadPrincipal() {
    const id = instanceStore.current?.id, current = ++version
    if (!id) { principalList.value = []; return }
    loading.value = true; failed.value = false
    try {
      if (supportPrincipal.value === null) {
        const response = await existsDevicePrincipalSupport()
        if (disposed || current !== version) return
        if (response.status !== 200) throw new Error('principal-support')
        supportPrincipal.value = !!response.result
      }
      if (!supportPrincipal.value) { principalList.value = []; return }
      const response = await getDevicePrincipal(id)
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('principal')
      principalList.value = response.result || []
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  async function handleReset() {
    const id = instanceStore.current?.id, current = version
    if (!id || resetting.value) return
    resetting.value = true
    try {
      const response = await resetDevicePrincipal(id)
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('principal-reset')
      onlyMessage($t('Principal.index.100001-7'))
      await loadPrincipal()
    } catch { if (!disposed && current === version) onlyMessage($t('Product.directory.loadFailed'), 'error') }
    finally { if (!disposed) resetting.value = false }
  }
  async function copyToClipboard(text: string, key: string) {
    if (!text) { onlyMessage($t('Principal.index.100001-10'), 'warning'); return }
    const id = instanceStore.current?.id
    try {
      await toClipboard(text)
      if (disposed || id !== instanceStore.current?.id) return
      if (timers.has(key)) clearTimeout(timers.get(key))
      copySuccessMap.value[key] = true
      onlyMessage($t('Principal.index.100001-8'))
      timers.set(key, setTimeout(() => { copySuccessMap.value[key] = false; timers.delete(key) }, 2000))
    } catch { if (!disposed) onlyMessage($t('Principal.index.100001-9'), 'error') }
  }
  function clearCopyFeedback() { timers.forEach(timer => clearTimeout(timer)); timers.clear(); copySuccessMap.value = {} }
  function refresh() { supportPrincipal.value = null; return loadPrincipal() }
  watch(() => instanceStore.current?.id, () => { clearCopyFeedback(); principalList.value = []; supportPrincipal.value = null; void loadPrincipal() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++; clearCopyFeedback() })
  return { $t, copySuccessMap, principalList, handleReset, copyToClipboard, refresh, loading, failed, resetting }
}
