import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore, useMenuStore, useOrganizationScopeStore, useUserStore } from '@jetlinks-web-core/store'
import { getProjectCodeFromLocation, getProjectIdFromLocation } from '@jetlinks-web-core/utils/project-runtime'
import { readTableSource } from '@jetlinks-web-core/utils/readTableFile'
import { homeAgentCapabilityRegistry } from '@jetlinks-web-core/layout/components/AiChat/homeAgentRegistry'
import type { TablePreviewSelection } from '@jetlinks-web-core/components/TablePreviewMapping/mapping'
import { queryDeviceProductPage_api } from '@device-manager-ui/api/device'
import { pluginTemplateDownload, templateDownload } from '../../../../../api/instance'
import { getIotDeviceListMenuCode } from '../../../list/hooks/useIotDeviceRouting'
import {
  deviceIdentityKind, deviceImportColumns, deviceImportPreviewProvider, devicePreviewFacts,
  previewDeviceImport, type DeviceImportPreview,
} from '../deviceImportPreview'
import type { ImportProduct } from './useInitialDeviceImportProduct'

/** 文件预览只属于打开它的产品、页面与授权范围。无需启动上传、导入任务或写入会话文件。 */
export function useDeviceImportPreview(product: ImportProduct) {
  const route = useRoute(), auth = useAuthStore(), menu = useMenuStore()
  const user = useUserStore(), org = useOrganizationScopeStore()
  const code = route.name === 'device/Instance' ? route.name : getIotDeviceListMenuCode(route)
  const project = () => getProjectCodeFromLocation() || getProjectIdFromLocation()
  const scope = () => JSON.stringify([route.fullPath, project(), org.revision, user.userInfo.id,
    product.id, product.accessProvider, product.accessId])
  const scopeKey = scope()
  const allowed = () => !!product.id && !!user.userInfo.id && user.isCurrentSession()
    && scopeKey === scope() && menu.hasMenu(code)
    && auth.hasPermission(code + ':import') && auth.hasPermission(code + ':view')
  const header = shallowRef<string[]>([]), selection = shallowRef<TablePreviewSelection>()
  const preview = shallowRef<DeviceImportPreview>()
  const plugin = product.accessProvider === 'plugin_gateway'
  const columns = computed(() => deviceImportColumns(header.value, plugin))
  const failed = ref(false), checking = ref(false)
  let pending: AbortController | undefined
  function change(next?: TablePreviewSelection) {
    pending?.abort()
    pending = undefined
    preview.value = selection.value = undefined
    checking.value = false
    const kind = deviceIdentityKind(header.value, plugin)
    if (!next || !kind || !allowed()) return
    const controller = pending = new AbortController()
    checking.value = true
    selection.value = next
    previewDeviceImport(next, product.id, kind, controller.signal)
      .then(rows => {
        if (controller === pending && allowed()) preview.value = rows
      })
      .catch(() => {
        if (controller === pending) failed.value = true
      })
      .finally(() => {
        if (controller === pending) checking.value = false
      })
  }

  // 模板在产品无结果时也可能返回通用列，先沿用产品选择器核实当前可见的启用产品。
  watch(allowed, (valid, _, cleanup) => {
    if (!valid) { failed.value = true; return }
    let active = true
    const current = () => active && allowed()
    const unregister = homeAgentCapabilityRegistry.register(deviceImportPreviewProvider(code, () => {
      if (current() && selection.value) return devicePreviewFacts(selection.value, preview.value)
    }), 'page')
    cleanup(() => {
      active = false
      unregister()
      change()
      header.value = []
    })
    failed.value = false
    queryDeviceProductPage_api({
      pageSize: 1, enabledOnly: true, terms: [{ column: 'id', termType: 'eq', value: product.id }],
    }).then(async page => {
      if (!current()) return
      const item = page.data[0]
      if (item?.id !== product.id || item.accessProvider !== product.accessProvider || item.accessId !== product.accessId) {
        failed.value = true
        return
      }
      const blob = await (plugin ? pluginTemplateDownload : templateDownload)(encodeURIComponent(product.id), 'csv')
      if (!current()) return
      if (!(blob instanceof Blob)) { failed.value = true; return }
      const table = await readTableSource(new File([blob], 'template.csv'))
      if (!current()) return
      header.value = table.header.map(label => label.trim().replace(/^\*|\*$/g, '').trim())
      failed.value = !columns.value.length
    }).catch(() => { if (current()) failed.value = true })
  }, { immediate: true, flush: 'sync' })
  return { scopeKey, allowed, columns, preview, checking, failed, change }
}
