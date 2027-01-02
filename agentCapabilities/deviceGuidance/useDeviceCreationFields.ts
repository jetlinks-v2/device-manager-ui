import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@jetlinks-web-core/store/auth'
import { useAgentPageFields } from '@jetlinks-web-core/layout/components/AiChat/useAgentPageFields'
import { useNewNamePrefill } from '@jetlinks-web-core/layout/components/AiChat/useNewNamePrefill'
import { DEVICE_AGENT_MENU_CODES } from '../deviceMenus'

interface DeviceCreationDraft {
  open: () => boolean
  visible: () => boolean
  product: () => { id: string; name: string } | undefined
  mode: () => string | undefined
  confirmationTarget?: () => HTMLElement | undefined
  form: { name: string; i18nMessages: Record<string, Record<string, string>> }
}

/** 只接入当前新建表单。产品、模板和扩展的选择及最终保存仍由业务页负责。 */
export function useDeviceCreationFields(menuCode: string, draft: DeviceCreationDraft) {
  if (!DEVICE_AGENT_MENU_CODES.instance.some(code => code === menuCode)) return
  const { t } = useI18n()
  const auth = useAuthStore()
  const legacy = menuCode === 'device/Instance'
  const visible = () => draft.open() && draft.visible()
  const label = () => t('IotDeviceList.basicFields.label.name')
  useAgentPageFields(menuCode, () => {
    if (!visible()) return []
    const section = t(legacy ? 'Save.index.902471-1' : 'IotDeviceList.add.basicInfoTitle')
    const fields = [{
      section, name: legacy ? t('Save.index.902471-6') : label(), required: true,
      description: t(legacy ? 'Save.index.902471-3' : 'IotDeviceList.basicFields.placeholder.name'),
    }]
    if (legacy) fields.push({
      section, name: t('Save.index.902471-9'), required: true, description: t('Save.index.902471-10'),
    })
    return fields
  }, 'add')

  // 同一份草稿中清空名称或编辑译名仍算手改。返回上一步、暂时失权都不重置。
  const edited = ref(false)
  const { form } = draft
  watch(draft.open, open => { if (!open) edited.value = false }, { flush: 'sync' })
  watch([() => form.name, () => form.i18nMessages?.name], () => {
    if (visible()) edited.value = true
  }, { deep: true, flush: 'sync' })
  const scope = () => {
    if (!visible() || !auth.hasPermission(`${menuCode}:add`)) return
    const product = draft.product()
    if (!product?.id || !product.name?.trim()) return
    return JSON.stringify([menuCode, product.id, draft.mode()])
  }
  const protectedName = () => edited.value || !!Object.keys(form.i18nMessages?.name ?? {}).length
  useNewNamePrefill({
    module: 'device-manager-ui',
    scope,
    scopeLabel: () => `${t('Save.index.902471-9')} · ${draft.product()?.name ?? ''}`,
    isCurrent: context => !!scope() && context.findCurrentMenu?.(menuCode)?.code === menuCode,
    read: () => form.name,
    edited: protectedName,
    confirmationTarget: () => {
      if (!scope() || form.name || protectedName()) return
      const target = draft.confirmationTarget?.()
      return target?.isConnected ? target : undefined
    },
    set: name => { form.name = name },
    maxLength: 64,
    label,
    description: () => t('DeviceFunctionGuidance.prefillName'),
  })
}
