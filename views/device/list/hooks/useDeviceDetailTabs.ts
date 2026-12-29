import { computed, onScopeDispose, ref, type Component, type Ref } from 'vue'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import { useMenuStore } from '@jetlinks-web-core/store'
import { useMetricSupport } from '@device-manager-ui/hooks/useMetricSupport'
import type { IotDevice } from '../types'
import type { DeviceDetailSubject, DeviceDetailTabProvider } from '../../../../deviceDetailProvider'
import { selectDeviceDetailTabs } from './deviceDetailTabs'

/** 跟踪模块注册和卸载；扩展内容由 owning module 提供，宿主只管理设备适用性。 */
export function useDeviceDetailTabs(device: Ref<DeviceDetailSubject | null>) {
  const menu = useMenuStore()
  const revision = ref(0)
  const unsubscribe = moduleRegistry.onChange(() => { revision.value += 1 })
  onScopeDispose(unsubscribe)
  const providers = computed(() => {
    void revision.value
    return moduleRegistry.getAllModuleIds().flatMap(moduleId =>
      Object.values(moduleRegistry.getResource(moduleId, 'deviceDetailTabs')) as DeviceDetailTabProvider[],
    )
  })
  const metricSupported = useMetricSupport(() => Boolean(device.value) && providers.value.some(provider => provider.key === 'metrics'))
  return computed(() => selectDeviceDetailTabs(device.value, providers.value.filter(provider =>
    (provider.key !== 'metrics' || metricSupported.value) && (!provider.menuCode || menu.hasMenu(provider.menuCode)),
  )))
}

/** 媒体模块按需注册。设备或权限变化时重算入口，销毁时同步注销模块监听。 */
export function useMediaPlaybackComponent(getDevice: () => IotDevice | undefined) {
  const menu = useMenuStore()
  const revision = ref(0)
  onScopeDispose(moduleRegistry.onChange(() => { revision.value++ }))
  return computed(() => {
    void revision.value
    const device = getDevice()
    if (!device || !menu.hasMenu('video/resources')) return undefined
    const matches = moduleRegistry.getResourceItem<(device: IotDevice) => boolean>('jetlinks-media-ui', 'apis', 'matchesPlaybackStatusDevice')
    return matches?.(device)
      ? moduleRegistry.getResourceItem<Component>('jetlinks-media-ui', 'components', 'MediaDevicePlaybackStatus')
      : undefined
  })
}
