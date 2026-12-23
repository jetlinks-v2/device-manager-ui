import { onActivated, onDeactivated, onScopeDispose, ref, shallowRef } from 'vue'
import type { IotDeviceProductTemplate } from '@device-manager-ui/api/device'
import { paramsEncodeQuery } from '@jetlinks-web-core/utils/encodeQuery'
import { getToken } from '@jetlinks-web/utils'
import { TOKEN_KEY_URL } from '@jetlinks-web/constants'
import { getBaseApi } from '@jetlinks-web-core/utils'

/**
 * 每次打开独享整行选择与格式，清空整行同时移除名称和 ID。只有确认时读取列表条件，
 * 同步打开下载，无异步结果或连接。停用时用 active 收起 Portal 并冻结操作，
 * visible 独立记录业务关闭，激活沿用草稿，关闭或卸载后拒绝重复提交。
 */
export function useDeviceExport(data: () => Record<string, unknown> | undefined, onClose: () => void) {
  const selectedProduct = shallowRef<IotDeviceProductTemplate>()
  const fileType = ref<'xlsx' | 'csv'>('xlsx')
  const visible = ref(true)
  const active = ref(true)
  onDeactivated(() => { active.value = false })
  onActivated(() => { active.value = true })
  onScopeDispose(() => { active.value = false })

  function exportDevices(productId: string, fileType: 'xlsx' | 'csv', data?: Record<string, unknown>) {
    const query = paramsEncodeQuery(data)
    const params = new URLSearchParams({ [TOKEN_KEY_URL]: getToken() })
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') params.append(key, String(value))
    })
    const productPath = productId ? `/${encodeURIComponent(productId)}` : ''
    window.open(`${window.location.origin}${getBaseApi()}/device-instance${productPath}/export.${fileType}?${params}`)
  }

  function close() {
    if (!active.value || !visible.value) return
    visible.value = false
    onClose()
  }

  function handleOk() {
    if (!active.value || !visible.value) return
    // 保持在点击的同步调用栈内，避免新窗口被浏览器拦截。
    exportDevices(selectedProduct.value?.id ?? '', fileType.value, data())
    close()
  }

  return { exportDevices, selectedProduct, fileType, active, visible, close, handleOk }
}
