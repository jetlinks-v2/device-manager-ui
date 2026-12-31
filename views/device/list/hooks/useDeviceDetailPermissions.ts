import type { Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { useDeviceListProvider } from './useDeviceListProvider'
import { getDeviceListRouteContext, getIotDeviceListMenuCode } from './useIotDeviceRouting'
import type { IotDevice } from '../types'

/**
 * 详情头部操作调用设备实例 API：需要当前入口的 IoT 写授权，编辑与删除另保留业务模块的按钮限制。
 * 资源中心与物联入口的菜单码不同，旧物联菜单缺少按钮定义时才以菜单可见性兼容。
 * 媒体按钮只授予媒体资源能力，不能据此推断设备实例也具有写权限。
 */
export function useDeviceDetailPermissions(device: Ref<IotDevice | null>) {
  const route = useRoute()
  const menu = useMenuStore()
  const auth = useAuthStore()
  const provider = useDeviceListProvider(device)
  return (action: 'add' | 'update' | 'delete' | 'enable' | 'disable'): boolean => {
    if (!device.value) return false
    const menuCode = getIotDeviceListMenuCode(route)
    // 菜单将设备启停统一定义为 action；详情页仍按当前状态区分启用/禁用文案和调用接口。
    const permissionAction = action === 'enable' || action === 'disable' ? 'action' : action
    if (getDeviceListRouteContext(route)) return auth.hasPermission(`${menuCode}:${permissionAction}`)
    if (menuCode === 'iot-user-edge-node-list') return auth.hasPermission(`${menuCode}:${permissionAction}`)
    const canWriteDevice = auth.hasPermission(`${menuCode}:${permissionAction}`)
      || auth.hasPermission(`device/Instance:${permissionAction}`)
      || (menuCode === 'iot-user/device/list' && menu.hasMenu(menuCode))
    // 启停和新增子设备统一由设备实例授权，视频等业务菜单可能没有定义对应的按钮。
    if (permissionAction === 'action' || permissionAction === 'add') return canWriteDevice
    return canWriteDevice && (!provider.value || provider.value.menuCode === 'iot-user/device/list' || auth.hasPermission(`${provider.value.menuCode}:${permissionAction}`))
  }
}
