import type { DeviceInstance } from "../views/device/Instance/typings"
import { defineStore } from "pinia"
import { detail } from '../api/instance'

// 每个 Pinia 实例独立验收写入。即使交接后又发布同一引用，旧回读也已失效。
const generations = new WeakMap<object, number>()
const owners = new WeakMap<object, symbol>()
const getGen = (store: object) => generations.get(store) ?? 0

/** 跨详情宿主只记录 Pinia 实例级所有权，子页回写不会抢占当前宿主。 */
export const getInstanceStoreGeneration = (store: object): number => getGen(store)

export const getInstanceStoreOwner = (store: object): symbol | undefined => owners.get(store)

export const claimInstanceStoreOwner = (store: object, owner: symbol): number => {
  owners.set(store, owner)
  const next = getGen(store) + 1
  generations.set(store, next)
  return next
}

export const releaseInstanceStoreOwner = (store: object, owner: symbol): boolean => {
  if (owners.get(store) !== owner) return false
  owners.delete(store)
  return true
}

interface InstanceWriter {
  current: DeviceInstance
  setCurrent: (current: DeviceInstance) => void
}

// 旧子设备上下文把单参数调用直接作为 Promise<void> 回调。重置传入删除前的持有者，
// 显式消费验收结果，同时防止删除等待期间已交接的同 ID 实例被回读覆盖。
function refresh(this: InstanceWriter, id: string): Promise<void>
function refresh(this: InstanceWriter, id: string, owner: DeviceInstance): Promise<boolean>
async function refresh(this: InstanceWriter, id: string, owner?: DeviceInstance): Promise<boolean | void> {
  const expectedGen = getGen(this), expectedCurrent = this.current
  if (owner && owner !== expectedCurrent) return false
  const resp = await detail(id)
  if (resp?.status !== 200 || getGen(this) !== expectedGen || this.current !== expectedCurrent
    || (expectedCurrent?.id && expectedCurrent.id !== id) || resp.result?.id !== id) return false
  this.setCurrent(resp.result)
  return true
}

export const useInstanceStore = defineStore({
  id: 'device',
  state: () => ({
    current: {} as DeviceInstance,
    detail: {} as DeviceInstance,
    tabActiveKey: 'Info'
  }),
  actions: {
    setCurrent(current: DeviceInstance) {
      generations.set(this, getGen(this) + 1)
      this.current = current
      this.detail = current
    },
    setState(state: {
      value: string;
      text: string;
    }) {
      this.current.state = state
      this.detail.state = state
    },
    refresh,
    setTabActiveKey(key: string) {
      this.tabActiveKey = key
    },
  }
})
