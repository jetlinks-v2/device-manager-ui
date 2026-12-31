import { computed } from 'vue'
import { useAuthStore } from '@jetlinks-web-core/store'

/** 告警操作单独授权，不能从菜单可见性或设备编辑权限推断。 */
export function useDeviceAlarmPermissions() {
  const auth = useAuthStore()
  const canAdd = computed(() => auth.hasPermission('iot-user/device/alarm:add'))
  const canUpdate = computed(() => auth.hasPermission('iot-user/device/alarm:update'))
  const canDelete = computed(() => auth.hasPermission('iot-user/device/alarm:delete'))
  const canHandle = computed(() => auth.hasPermission('iot-user/device/alarm:handle'))
  const canManageScope = computed(() => auth.hasPermission('iot-user/device/alarm:manageScope'))
  return { canAdd, canUpdate, canDelete, canHandle, canManageScope }
}
