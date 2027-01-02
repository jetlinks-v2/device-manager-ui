import { onScopeDispose, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter, type RouteLocationNormalized } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'

/** 业务页统一保护新建草稿。关闭和路由离开共用一次决定，避免助手再确认。 */
export function useDeviceCreationLeave(options: {
  open: () => boolean
  editing: () => boolean
  form: object
  discard: () => void
}) {
  const router = useRouter()
  const { t } = useI18n()
  let dirty = false
  let dismiss: (() => void) | undefined
  let removeAfterNavigation: (() => void) | undefined
  function cleanup() {
    dismiss?.()
    removeAfterNavigation?.()
    removeAfterNavigation = undefined
  }
  watch(options.form, () => {
    if (options.open() && options.editing()) dirty = true
  }, { deep: true, flush: 'sync' })
  watch(options.open, () => {
    dirty = false
    cleanup()
  }, { flush: 'sync' })
  onScopeDispose(cleanup)

  function confirmDiscard() {
    if (!options.open() || !dirty) return true
    if (dismiss) return false
    return new Promise<boolean>(resolve => {
      const finish = (discard: boolean) => {
        if (dismiss !== cancel) return
        dismiss = undefined
        resolve(discard)
      }
      const cancel = () => { finish(false); dialog.destroy() }
      const dialog = Modal.confirm({
        title: t('ThingModelEditor.unsaved'),
        okText: t('PropertyRules.discardAction'),
        okButtonProps: { danger: true },
        cancelText: t('AgentMapping.keep'),
        autoFocusButton: 'cancel',
        onOk: () => finish(true),
        onCancel: () => finish(false),
        afterClose: () => finish(false),
      })
      dismiss = cancel
    })
  }

  async function leave(to: RouteLocationNormalized) {
    if (!options.open() || !dirty || to.name === 'Login') return true
    if (!await confirmDiscard()) return false
    // 其他页面守卫仍可拦截；只在路由实际到达后关闭 KeepAlive 中的原草稿。
    removeAfterNavigation?.()
    removeAfterNavigation = router.afterEach((target, _, failure) => {
      removeAfterNavigation?.()
      removeAfterNavigation = undefined
      if (!failure && target === to && options.open()) options.discard()
    })
    return true
  }
  onBeforeRouteLeave(leave)
  onBeforeRouteUpdate((to, from) => {
    if (to.path !== from.path || to.query.projectId !== from.query.projectId || to.query.action === 'create') return leave(to)
  })
  return confirmDiscard
}
