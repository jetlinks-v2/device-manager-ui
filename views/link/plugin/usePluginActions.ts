import { inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage, mergeObjectArrays } from '@jetlinks-web-core/utils'
import { removeFn } from '../../../api/link/plugin'
import type { PluginDriverRecord } from '../../../api/link/pluginRuntime'
import { getI18nText } from '../../../utils/i18n'

export interface PluginCardAction {
  key: string
  text: string
  icon: string
  disabled?: boolean
  popConfirm?: {
    title?: string
    content?: string
    okButtonProps?: { danger?: boolean }
    onConfirm?: () => unknown
  }
  tooltip?: { title?: string }
  onClick?: () => unknown
}

export function usePluginActions(refresh: () => void) {
  const { t } = useI18n()
  const visible = ref(false)
  const editData = ref<PluginDriverRecord>()
  const parent = inject<{ getActions?: (data: PluginDriverRecord) => PluginCardAction[] }>('getActions', {})

  function add() {
    editData.value = undefined
    visible.value = true
  }

  function save() {
    visible.value = false
    refresh()
  }

  function actions(data: PluginDriverRecord): PluginCardAction[] {
    const managed = !!(data.configuration?.sourceId || data.configuration?.autoCreate)
    const displayName = getI18nText(data, 'name') || data.id
    const actionLabel = (key: string) => t(`plugin.index.293829-${key === 'update' ? '8' : '9'}`)
    const tooltip = (key: string) => (managed ? { title: t('plugin.index.293829-14', [actionLabel(key)]) } : undefined)

    return mergeObjectArrays([
      {
        key: 'update',
        text: actionLabel('update'),
        icon: 'EditOutlined',
        disabled: managed,
        tooltip: tooltip('update'),
        onClick: () => {
          editData.value = data
          visible.value = true
        },
      },
      {
        key: 'delete',
        text: actionLabel('delete'),
        icon: 'DeleteOutlined',
        disabled: managed,
        tooltip: tooltip('delete'),
        popConfirm: {
          title: t('plugin.index.deleteConfirmTitle', { name: displayName }),
          content: t('plugin.index.deleteConfirmContent'),
          okButtonProps: { danger: true },
          onConfirm: async () => {
            try {
              const response: any = await removeFn(data.id)
              const succeeded = response?.success !== undefined
                ? Boolean(response.success)
                : response?.status === 200
              if (succeeded) {
                onlyMessage(t('plugin.index.293829-11'))
                refresh()
              } else {
                onlyMessage(response?.message || t('plugin.index.293829-12'), 'error')
              }
            } catch (error: any) {
              onlyMessage(error?.response?.data?.message || error?.message || t('plugin.index.293829-12'), 'error')
            }
          },
        },
      },
    ], parent.getActions?.(data) || []).filter((item: PluginCardAction) => item.key !== 'view')
  }

  return { visible, editData, add, save, actions }
}
