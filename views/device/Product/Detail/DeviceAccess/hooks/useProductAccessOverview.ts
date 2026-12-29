import { computed, ref, useId } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useResponsivePanel } from '@jetlinks-web-core/components/Splitter/useResponsivePanel'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { getProductDeviceListMenuCode } from '../../../../../../deviceListProvider'
import { getI18nText } from '../../../../../../utils/i18n'
import type { useProductDeviceAccess } from './useProductDeviceAccess'

export type AccessHelpTopic = 'general' | 'connection' | 'parameters' | 'storage'
const helpIcons = { connection: 'ApiOutlined', parameters: 'ControlOutlined', deviceParameters: 'HddOutlined', storage: 'DatabaseOutlined', notStored: 'StopOutlined', migration: 'WarningOutlined', protocol: 'CodeOutlined' } as const
type AccessHelpSection = keyof typeof helpIcons
export function useProductAccessOverview(state: ReturnType<typeof useProductDeviceAccess>) {
  const { t } = useI18n()
  const body = ref<HTMLElement>(), inlineHelp = ref<HTMLElement>(), drawerHelp = ref<HTMLElement>()
  const helpId = `product-access-help-${useId()}`
  const { width } = useElementSize(body)
  const compact = computed(() => width.value > 0 && width.value < 860)
  const collapsedPreference = ref(false)
  const panel = useResponsivePanel(collapsedPreference, compact)
  const topic = ref<AccessHelpTopic>('general'), protocolOpen = ref(false)
  const helpTarget = computed(() => compact.value ? drawerHelp.value : inlineHelp.value)
  const drawerWidth = computed(() => Math.min(360, Math.max(0, width.value - 24)))
  const isProject = isProjectRuntime() && !isPrivateDeployment()
  const menu = useMenuStore()
  const canViewDevices = computed(() => menu.hasMenu(getProductDeviceListMenuCode(state.productStore.current?.accessProvider)))
  const canEdit = computed(() => !isProject && state.permissionStore.hasPermission('device/Product:update'))
  const editingDisabled = computed(() => state.submitLoading.value || state.accessLoading.value || state.metadataVisible.value || !canEdit.value)
  const hasParameters = computed(() => state.metadata.value.some(group => group.properties?.length) || state.productTypes.value.length || (state.access.value.configuration?.gateways || []).some((gateway: any) => gateway.transportDetail?.allConfig?.some((group: any) => group.properties?.length)))
  const protocolName = computed(() => getI18nText(state.access.value.protocolDetail, 'name') || state.productStore.current.protocolName)
  const messages = computed(() => ({ save: t('Product.directory.save'), cancel: t('Product.directory.cancel'), empty: t('Product.directory.notSet'), saving: t('Product.access.saving'), failed: t('Product.access.saveFailed') }))
  const help = computed(() => ({
    title: t(topic.value === 'general' ? 'Product.access.explanation' : `Product.access.${topic.value}`),
    sections: ((topic.value === 'general' ? ['connection', 'parameters', 'storage'] : topic.value === 'parameters' ? ['parameters', 'deviceParameters'] : topic.value === 'storage' ? ['storage', 'notStored', 'migration'] : ['connection', 'protocol']) as AccessHelpSection[])
      .map(key => ({ key, icon: helpIcons[key], title: t(`Product.access.help.${key}.title`), text: t(`Product.access.help.${key}.text`) })),
  }))
  function openHelp(next: AccessHelpTopic = 'general') { topic.value = next; panel.setCollapsed(false) }
  function closeHelp() { panel.setCollapsed(true) }
  function addresses(gateway: Record<string, any>) {
    const entries = gateway.channelInfo?.addresses
    return Array.isArray(entries) ? entries.filter(item => typeof item.address === 'string' && item.address.trim())
      : typeof gateway.channelInfo?.address === 'string' && gateway.channelInfo.address.trim() ? [{ address: gateway.channelInfo.address }] : []
  }
  function connection(gateway: Record<string, any>) {
    return {
      addresses: addresses(gateway),
      protocol: getI18nText(gateway.protocolDetail, 'name') || (gateway === state.access.value ? protocolName.value : ''),
      emptyText: gateway.channel === 'network' && !gateway.channelInfo ? t('Product.access.networkMissing') : undefined,
    }
  }
  return { body, inlineHelp, drawerHelp, helpId, compact, helpTarget, drawerWidth, panel, help, topic, protocolOpen, isProject, canEdit, editingDisabled, hasParameters, protocolName, messages, connection, openHelp, closeHelp, canViewDevices }
}
