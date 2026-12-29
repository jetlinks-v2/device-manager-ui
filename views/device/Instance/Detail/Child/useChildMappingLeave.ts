import { onActivated, onDeactivated, onMounted, onScopeDispose } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { Modal } from 'ant-design-vue'
import { EventEmitter, getToken } from '@jetlinks-web/utils'
import type { ChildMappingState } from './useChildMappingState'

/** 宿主 Tab 与路由离开共用未保存确认，停用或销毁后释放全局事件。 */
export function useChildMappingLeave(state: ChildMappingState, saveAll: (callback?: unknown) => Promise<boolean | void>) {
  const { $t, editStatus, isToDetail } = state
  let subscribed = false
  function TabsChange(next?: () => void, cancel?: () => void) {
    if (!editStatus.value || !getToken()) { next?.(); return }
    const modal = Modal.confirm({ content: $t('Child.index.135369-36'), okText: $t('Child.index.135369-2'), cancelText: $t('Child.index.135369-37'), zIndex: 1400, closable: true,
      onOk: async () => { if (await saveAll(next) === false) throw new Error($t('Save.index.912481-23')) }, onCancel: (event: unknown) => {
        modal.destroy()
        if (event && typeof event === 'object' && 'triggerCancel' in event && event.triggerCancel) cancel?.()
        else next?.()
      } })
  }
  onBeforeRouteUpdate((_to, _from, next) => { if (isToDetail.value) next(); else TabsChange(() => next(), () => next(false)) })
  onBeforeRouteLeave((_to, _from, next) => { if (isToDetail.value) next(); else TabsChange(() => next(), () => next(false)) })
  function subscribe() { if (!subscribed) { EventEmitter.subscribe(['ChildTabs'], TabsChange); subscribed = true } }
  function unsubscribe() { if (subscribed) { EventEmitter.unSubscribe(['ChildTabs'], TabsChange); subscribed = false } }
  onMounted(subscribe); onActivated(subscribe); onDeactivated(unsubscribe)
  onScopeDispose(() => { unsubscribe(); editStatus.value = false })
  return { TabsChange }
}
