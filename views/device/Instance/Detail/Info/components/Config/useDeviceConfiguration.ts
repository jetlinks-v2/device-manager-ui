import { onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { getConfigMetadata, _deploy, configurationReset } from '@device-manager-ui/api/instance'
import { getCompositeProviderDetail, list, getProviders } from '@device-manager-ui/api/link/accessConfig'
import { onlyMessage } from '@jetlinks-web/utils'
import type { DeviceConfigurationGroup, DeviceConfigurationGateway, DeviceConfigurationAccess } from './deviceConfiguration'

/** 配置读取按设备与接入 ID 隔离，产品继承配置与设备独立配置沿用同一保存入口。 */
export function useDeviceConfiguration(saved: () => void) {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore()
  const visible = ref(false), loading = ref(false), failed = ref(false), busy = ref(false)
  const config = ref<DeviceConfigurationGroup[]>([]), activeKey = ref<string[]>([])
  const gatewaysDetail = ref<DeviceConfigurationGateway[]>([]), access = ref<DeviceConfigurationAccess>({})
  const providers = ref<{ id: string; description?: string }[]>([])
  let version = 0, disposed = false
  async function load() {
    const current = ++version, id = instanceStore.current?.id, accessId = instanceStore.current?.accessId
    config.value = []; gatewaysDetail.value = []; access.value = {}; activeKey.value = []
    if (!id) return
    loading.value = true; failed.value = false
    try {
      const metadata = await getConfigMetadata(id)
      if (disposed || current !== version) return
      if (metadata.status !== 200) throw new Error('metadata')
      config.value = metadata.result || []
      if (accessId) {
        const response = await list({ terms: [{ column: 'id', value: accessId }] })
        if (disposed || current !== version) return
        if (response.status !== 200) throw new Error('access')
        access.value = response.result?.data?.[0] || {}
        if (access.value.provider === 'composite-device-gateway') {
          const gateways = await getCompositeProviderDetail(access.value.configuration?.gateways || [])
          if (disposed || current !== version) return
          if (gateways.status !== 200) throw new Error('gateways')
          gatewaysDetail.value = gateways.result || []
          activeKey.value = gatewaysDetail.value[0]?.id ? [gatewaysDetail.value[0].id] : []
        }
      }
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  async function perform(request: (id: string) => Promise<{ status: number }>, message: string) {
    const id = instanceStore.current?.id, current = version
    if (!id || busy.value) return
    busy.value = true
    try {
      const response = await request(id)
      if (disposed || current !== version) return response
      if (response.status !== 200) throw new Error('configuration')
      onlyMessage($t(message))
      await instanceStore.refresh(id)
      return response
    } catch { if (!disposed && current === version) onlyMessage($t('Product.directory.loadFailed'), 'error') }
    finally { if (!disposed) busy.value = false }
  }
  const deployBtn = () => perform(_deploy, 'Config.index.926765-9')
  const resetBtn = () => perform(configurationReset, 'Config.index.926765-10')
  async function saveBtn() {
    visible.value = false
    const current = version, id = instanceStore.current?.id
    try { if (id) await Promise.resolve(instanceStore.refresh(id)) }
    catch { if (!disposed && current === version) onlyMessage($t('Product.directory.loadFailed'), 'error'); return }
    if (!disposed && current === version) { await load(); saved() }
  }
  void getProviders().then((response: { status: number; result?: { id: string; description?: string }[] }) => {
    if (!disposed && response.status === 200) providers.value = response.result || []
  }).catch(() => {})
  watch(() => [instanceStore.current?.id, instanceStore.current?.accessId], () => { void load() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { $t, instanceStore, visible, loading, failed, busy, config, activeKey, gatewaysDetail, access, providers, load, deployBtn, resetBtn, saveBtn }
}
