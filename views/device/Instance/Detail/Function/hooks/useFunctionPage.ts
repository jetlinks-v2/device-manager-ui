import { computed, ref } from 'vue'
import { useInstanceStore } from '../../../../../../store/instance'
import { useMenuStore } from '@jetlinks-web-core/store'
import { usePermission } from '@jetlinks-web/hooks'
import type { MetadataDocument } from '@jetlinks-web-core/components/Metadata/types'

/** 函数页只承接录入方式切换与原物模型导航权限。 */
export function useFunctionPage() {
  const instance = useInstanceStore(), menu = useMenuStore(), activeKey = ref('Simple')
  const { hasPerm } = usePermission(ref('device/Product:update'))
  const metadata = computed<MetadataDocument>(() => { try { return JSON.parse(instance.detail?.metadata || '{}') } catch { return {} } })
  return { activeKey, hasPerm, metadata, onJump: () => menu.jumpPage('device/Product/Detail', { params: { id: instance.current.productId, tab: 'Metadata' } }) }
}
