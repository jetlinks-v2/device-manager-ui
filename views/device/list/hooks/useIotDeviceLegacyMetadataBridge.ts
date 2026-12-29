/**
 * 本桥按引用释放自己发布的旧物模型，Store 按实例代次拒绝迟到回读，编辑器另核对宿主设备 ID。
 * 只响应当前设备通知，独立页刷新，嵌入页通知宿主。
 * 停用时合并嵌入通知，激活后同一设备只通知一次。身份切换丢弃旧通知，销毁时释放自有引用和监听。
 */
import { onScopeDispose } from 'vue'
import { EventEmitter } from '@jetlinks-web/utils'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import type { DeviceInstance } from '@device-manager-ui/views/device/Instance/typings'
import type { IotDevice } from '../types'
import { buildLegacyDeviceInstance } from './iotDeviceDetailPresentation'

interface MetadataOptions {
  getDeviceId: () => string | undefined
  isActive: () => boolean
  isEmbedded: () => boolean
  onEmbeddedMetadataChanged?: () => void
  onStandaloneRefresh: () => Promise<void>
  onInactiveMetadataChanged: () => void
}

export function useIotDeviceLegacyMetadataBridge(options: MetadataOptions) {
  const instanceStore = useInstanceStore()
  let syncedMetadataCurrent: typeof instanceStore.current | undefined
  let disposed = false
  let pendingEmbeddedNotifyId: string | undefined

  function clearPendingEmbeddedNotify() {
    pendingEmbeddedNotifyId = undefined
  }
  function flushPendingEmbeddedNotify() {
    if (disposed || !options.isActive() || !options.isEmbedded() || !pendingEmbeddedNotifyId
      || pendingEmbeddedNotifyId !== options.getDeviceId()) return
    clearPendingEmbeddedNotify()
    options.onEmbeddedMetadataChanged?.()
  }

  function syncLegacyMetadataDevice(current: IotDevice | null) {
    if (current && !disposed) {
      instanceStore.setCurrent(buildLegacyDeviceInstance(current))
      // 必须记录 Pinia 写入后的代理。并存面板即使设备 ID 相同，也不共享释放权。
      syncedMetadataCurrent = instanceStore.current
    } else {
      if (syncedMetadataCurrent && instanceStore.current === syncedMetadataCurrent) {
        instanceStore.setCurrent({} as DeviceInstance)
      }
      syncedMetadataCurrent = undefined
    }
  }

  function onMetadataChanged(payload?: { type?: string; id?: string }) {
    if (disposed || payload?.type !== 'device' || !payload.id || payload.id !== options.getDeviceId()) return
    if (!options.isActive()) {
      if (options.isEmbedded()) pendingEmbeddedNotifyId = payload.id
      options.onInactiveMetadataChanged()
    } else if (options.isEmbedded()) options.onEmbeddedMetadataChanged?.()
    else void options.onStandaloneRefresh()
  }

  EventEmitter.subscribe(['MetadataChanged'], onMetadataChanged)
  onScopeDispose(() => {
    disposed = true
    clearPendingEmbeddedNotify()
    syncLegacyMetadataDevice(null)
    EventEmitter.unSubscribe(['MetadataChanged'], onMetadataChanged)
  })
  return { syncLegacyMetadataDevice, clearPendingEmbeddedNotify, flushPendingEmbeddedNotify }
}
