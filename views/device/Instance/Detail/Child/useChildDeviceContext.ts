import { computed, inject, onScopeDispose, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { detail as queryDeviceDetail } from '../../../../../api/instance'
import { useInstanceStore } from '../../../../../store/instance'
import type { DeviceInstance } from '../../typings'
import { buildIotDeviceDetailPath, resolveIotProjectId } from '../../../list/hooks/useIotDeviceRouting'

interface ChildDeviceContext {
  detail: Ref<DeviceInstance>
  edgeMapping: Readonly<Ref<boolean>>
  refresh: () => Promise<void>
  openDevice: (id: string) => void
}

export interface ChildDeviceMappingHandle {
  handleRefresh: () => void
  beforeLeave: (next: () => void) => void
}

const childDeviceContextKey: InjectionKey<ChildDeviceContext> = Symbol('child-device-context')

/** 映射页及其弹窗共用宿主设备；原设备详情入口继续使用自身的实例状态。 */
export function useChildDeviceContext(): ChildDeviceContext {
  const context = inject(childDeviceContextKey, undefined)
  if (context) return context

  const store = useInstanceStore()
  const { detail } = storeToRefs(store)
  const menu = useMenuStore()
  return {
    detail,
    edgeMapping: ref(true),
    refresh: () => store.refresh(detail.value.id),
    openDevice: id => { menu.jumpPage('device/Instance/Detail', { params: { id } }) },
  }
}

/** 为嵌入的映射工作区提供局部设备上下文，不写入全局设备详情 store。 */
export function useEmbeddedChildDeviceContext(
  deviceId: Readonly<Ref<string>>,
  mapping: Ref<ChildDeviceMappingHandle | undefined>,
  edgeMapping: Readonly<Ref<boolean>>,
) {
  const route = useRoute()
  const router = useRouter()
  const detail = ref<DeviceInstance>({} as DeviceInstance)
  const loading = ref(false)
  const loadFailed = ref(false)
  const ready = computed(() => Boolean(deviceId.value && detail.value.id === deviceId.value))
  let requestVersion = 0

  async function loadDetail() {
    const id = deviceId.value
    const version = ++requestVersion
    loadFailed.value = false
    if (!id) return
    loading.value = true
    try {
      const response = await queryDeviceDetail(id)
      // 切换网关或卸载后，旧请求不能重新挂载旧网关的映射页。
      if (version !== requestVersion) return
      if (response.status === 200 && response.result?.id === id) {
        detail.value = response.result
      } else {
        loadFailed.value = true
      }
    } catch {
      if (version === requestVersion) loadFailed.value = true
    } finally {
      if (version === requestVersion) loading.value = false
    }
  }

  function openDevice(id: string) {
    // 根列表与物联子菜单的 code 不同，复用列表路径生成器，保留当前已授权入口。
    void router.push(buildIotDeviceDetailPath(resolveIotProjectId(route), id, { tab: 'overview' }, route))
  }

  function beforeLeave(next: () => void) {
    if (mapping.value) mapping.value.beforeLeave(next)
    else next()
  }

  function refresh() {
    beforeLeave(async () => {
      await loadDetail()
      if (!loadFailed.value) mapping.value?.handleRefresh()
    })
  }

  provide(childDeviceContextKey, { detail, edgeMapping, refresh: loadDetail, openDevice })
  watch(deviceId, () => {
    detail.value = {} as DeviceInstance
    void loadDetail()
  }, { immediate: true })
  onScopeDispose(() => { requestVersion++ })

  return { loading, loadFailed, ready, refresh, beforeLeave }
}
