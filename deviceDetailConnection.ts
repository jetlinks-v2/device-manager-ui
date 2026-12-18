import { inject, provide, reactive, type InjectionKey, type UnwrapRef } from 'vue'
import { useDeviceConnectionObservation } from './components/device-detail/useDeviceConnectionObservation'

export type DeviceConnectionSubject = Parameters<typeof useDeviceConnectionObservation>[0]
export type DeviceConnectionObservation = UnwrapRef<ReturnType<typeof useDeviceConnectionObservation>>
const observationKey: InjectionKey<{ deviceId: () => string; projectId: () => string | undefined; scope: () => string | undefined; status: () => string; observation: DeviceConnectionObservation }> = Symbol('device-detail-connection-observation')

export function provideDeviceConnectionObservation(subject: DeviceConnectionSubject): DeviceConnectionObservation {
  const observation = reactive(useDeviceConnectionObservation(subject))
  provide(observationKey, { deviceId: () => subject.deviceId, projectId: () => subject.projectId, scope: () => subject.scope, status: () => subject.status, observation })
  return observation
}

/** 同一详情的状态入口和紧凑指标共用一份采样状态，跨模块从注册表同步获取。 */
export function useDeviceConnectionHeader(subject: DeviceConnectionSubject): DeviceConnectionObservation {
  return useDeviceConnectionObservationSource(subject).observation
}

/** A shared detail observation retains the owning device status for read-only consumers. */
export function useDeviceConnectionObservationSource(subject: DeviceConnectionSubject) {
  const provided = inject(observationKey)
  const shared = provided?.deviceId() === subject.deviceId
    && (subject.projectId === undefined || provided.projectId() === subject.projectId)
    && (subject.scope === undefined || provided.scope() === subject.scope)
  if (shared && provided) return { observation: provided.observation, status: provided.status }
  return { observation: reactive(useDeviceConnectionObservation(subject)), status: () => subject.status }
}
