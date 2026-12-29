import { computed, inject, onScopeDispose, provide, type InjectionKey, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import type { DashboardObject } from '@jetlinks-web-core/components/DashBoardCanvas/object-context'
import { useUserStore } from '@jetlinks-web-core/store/user'
import { getProjectCodeFromLocation } from '@jetlinks-web-core/utils/project-runtime'
import { getBaseApi } from '@jetlinks-web-core/utils/request-context'
import { createResourcePool } from './resourcePool'
import type { RealtimePropertyRow } from '../shared'

export interface DeviceDetailContext {
  deviceId: Readonly<Ref<string>>
  properties?: Readonly<Ref<RealtimePropertyRow[]>>
  scope: Readonly<Ref<string>>
  pool: ReturnType<typeof createResourcePool>
}
const contextKey: InjectionKey<DeviceDetailContext> = Symbol('device-detail-dashboard')
const dashboardPools = new WeakMap<DashboardObject, ReturnType<typeof createResourcePool>>()

/** Shared identity for device-detail reads and personal dashboard state. */
export function useDeviceDetailScope() {
  const user = useUserStore(), route = useRoute()
  return computed(() => {
    void route?.fullPath
    return JSON.stringify([user.userInfo.id || '', route?.params.projectId || route?.query.projectId || getProjectCodeFromLocation() || '', getBaseApi()])
  })
}

function dashboardPool(object: DashboardObject) {
  const pool = dashboardPools.get(object) ?? createResourcePool()
  dashboardPools.set(object, pool)
  return pool
}

/** 设备由宿主或组件配置显式提供；账号、项目和API根地址共同隔离业务结果与个人布局。 */
export function createDeviceDetailContext(
  deviceId: Readonly<Ref<string>>,
  properties?: Readonly<Ref<RealtimePropertyRow[]>>,
  object?: DashboardObject
): DeviceDetailContext {
  const pool = object ? dashboardPool(object) : createResourcePool()
  const scope = useDeviceDetailScope()
  // A dashboard pool releases each entry when its last card unsubscribes.
  if (!object) onScopeDispose(() => pool.dispose())
  return { deviceId, properties, scope, pool }
}
export function provideDeviceDetailContext(deviceId: Readonly<Ref<string>>, properties?: Readonly<Ref<RealtimePropertyRow[]>>) {
  const context = createDeviceDetailContext(deviceId, properties)
  provide(contextKey, context)
  return context
}
export const useDeviceDetailContext = () => inject(contextKey, undefined)
