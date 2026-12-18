import { computed, inject, onScopeDispose, provide, type InjectionKey, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import type { DashboardObject } from '@jetlinks-web-core/components/DashBoardCanvas/object-context'
import { useUserStore } from '@jetlinks-web-core/store/user'
import { getProjectCodeFromLocation } from '@jetlinks-web-core/utils/project-runtime'
import { getBaseApi } from '@jetlinks-web-core/utils/request-context'
import { createResourcePool } from './resourcePool'
import type { OverviewPropertyMode } from '../../../utils/deviceThingModel'
import type { RealtimePropertyRow } from '../shared'

export interface DeviceDetailContext {
  deviceId: Readonly<Ref<string>>
  properties?: Readonly<Ref<RealtimePropertyRow[]>>
  propertyMode?: Readonly<Ref<OverviewPropertyMode>>
  totalPropertyCount?: Readonly<Ref<number>>
  scope: Readonly<Ref<string>>
  pool: ReturnType<typeof createResourcePool>
}
const contextKey: InjectionKey<DeviceDetailContext> = Symbol('device-detail-dashboard')
const dashboardPools = new WeakMap<DashboardObject, ReturnType<typeof createResourcePool>>()

function dashboardPool(object: DashboardObject) {
  const pool = dashboardPools.get(object) ?? createResourcePool()
  dashboardPools.set(object, pool)
  return pool
}

/** 设备由宿主或组件配置显式提供；账号、项目和API根地址共同隔离业务结果与个人布局。 */
export function createDeviceDetailContext(
  deviceId: Readonly<Ref<string>>,
  properties?: Readonly<Ref<RealtimePropertyRow[]>>,
  object?: DashboardObject,
  propertyMode?: Readonly<Ref<OverviewPropertyMode>>,
  totalPropertyCount?: Readonly<Ref<number>>,
): DeviceDetailContext {
  const user = useUserStore(), route = useRoute()
  const pool = object ? dashboardPool(object) : createResourcePool()
  const scope = computed(() => {
    // URL本身不是缓存键；读取响应式路由仅用于使项目根地址/编码随导航重新求值。
    void route?.fullPath
    return JSON.stringify([user.userInfo.id || '', route?.params.projectId || route?.query.projectId || getProjectCodeFromLocation() || '', getBaseApi()])
  })
  // A dashboard pool releases each entry when its last card unsubscribes.
  if (!object) onScopeDispose(() => pool.dispose())
  return { deviceId, properties, propertyMode, totalPropertyCount, scope, pool }
}
export function provideDeviceDetailContext(
  deviceId: Readonly<Ref<string>>,
  properties: Readonly<Ref<RealtimePropertyRow[]>>,
  propertyMode?: Readonly<Ref<OverviewPropertyMode>>,
  totalPropertyCount?: Readonly<Ref<number>>,
) {
  const context = createDeviceDetailContext(deviceId, properties, undefined, propertyMode, totalPropertyCount)
  provide(contextKey, context)
  return context
}
export const useDeviceDetailContext = () => inject(contextKey, undefined)
