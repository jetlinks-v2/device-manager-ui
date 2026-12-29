import { shallowRef, type InjectionKey } from 'vue'
import { queryDeviceAlarmNotifyUsers } from '../service'

export interface AlarmRecipientOption {
  value: string
  label: string
  description?: string
  icon?: string
  unavailable?: boolean
}

/**
 * 卡片组或弹窗持有的选中项缓存。按用户 ID 合并重叠请求，只保存展示信息，不缓存联系方式。
 * 作用域所有者在换对象、授权变化或卸载时 reset，旧代不能写回或删除新代同 ID 的在途请求。
 */
export function createAlarmRecipientCache() {
  const options = shallowRef(new Map<string, AlarmRecipientOption>())
  const revision = shallowRef(0)
  const pending = new Map<string, Promise<void>>()

  function remember(values: AlarmRecipientOption[]) {
    options.value = new Map([...options.value, ...values.map(({ value, label, description, icon, unavailable }) =>
      [value, { value, label, description, icon, unavailable }] as const)])
    return values
  }

  async function load(values: string[]) {
    const ids = [...new Set(values)]
    const missing = ids.filter(id => !options.value.has(id) && !pending.has(id))
    if (missing.length) {
      const token = revision.value
      const request = queryDeviceAlarmNotifyUsers({ paging: false, userIds: missing }).then(result => {
        if (token !== revision.value) return
        const found = new Map(result.data.map(user => [user.id, user]))
        remember(missing.map(id => {
          const user = found.get(id)
          return user ? { value: id, label: user.name, description: user.username, icon: 'UserOutlined' }
            : { value: id, label: id, unavailable: true }
        }))
      }).finally(() => {
        // 比较 Promise 身份，避免旧请求的 finally 删除同一用户的新请求。
        missing.forEach(id => { if (pending.get(id) === request) pending.delete(id) })
      })
      missing.forEach(id => pending.set(id, request))
    }
    await Promise.all([...new Set(ids.map(id => pending.get(id)).filter(Boolean))])
  }

  function reset() {
    pending.clear()
    options.value = new Map()
    revision.value++
  }
  return { options, revision, remember, load, reset }
}

export type AlarmRecipientCache = ReturnType<typeof createAlarmRecipientCache>
export const alarmRecipientCacheKey: InjectionKey<AlarmRecipientCache> = Symbol('alarm-recipient-cache')
