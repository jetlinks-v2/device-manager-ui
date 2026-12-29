import { useInstanceStore } from '../../../../../../store/instance'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import type { ManualInspectionData } from './diagnostic.types'

/** 人工检查沿用现有产品、设备和接入配置入口。 */
export function useDiagnosticInspectionNavigation(getData: () => ManualInspectionData) {
  const instanceStore = useInstanceStore()
  const menuStore = useMenuStore()
  function openConfiguration() {
    const data = getData()
    if (data.type === 'device') instanceStore.tabActiveKey = 'Info'
    else if (data.type === 'product')
      menuStore.jumpPage('device/Product/Detail', { params: { id: data.productId, tab: 'Device' } })
    else menuStore.jumpPage('link/AccessConfig/Detail', { params: { id: data.configuration?.id } })
  }
  return { openConfiguration }
}
