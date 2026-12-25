import { onScopeDispose, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useProductStore, type ProductDetailLoadResult } from '../../../../../store/product'
import { useAuthStore } from '@jetlinks-web-core/store'
import { _deploy, _undeploy, deleteProduct, modify, detail } from '../../../../../api/product'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { updateProductCreatedGuide } from '../../hooks/useProductCreatedGuide'
import { productErrorMessage } from '../../services/productError'
import type { ProductHeaderChange } from '../productHeader'

/** 摘要编辑和产品状态动作共享提交锁，刷新始终校验当前实体。 */
export function useProductHeaderActions(
  syncActiveTab: () => void,
  backToProductList: () => void,
  isOnboarding: () => boolean,
  onRefreshStatus?: (result?: ProductDetailLoadResult, targetId?: string) => void,
) {
const { t: $t } = useI18n()
const route = useRoute(), productStore = useProductStore(), permissionStore = useAuthStore()
const headerSaving = ref(false), headerField = ref<string>()
let disposed = false
onScopeDispose(() => { disposed = true })
const isCreatedProductOnboarding = { get value() { return isOnboarding() } }
function refreshCurrent() {
  const targetId = String(route.params.id || '')
  if (!targetId) return Promise.resolve(undefined)
  // 保存或启停后只刷新当前产品摘要，不重置用户正在查看的一级入口；仅当前实体且最新请求才同步 404 状态。
  const refreshPromise = productStore.refresh(targetId)
  const requestId = productStore.detailRequest
  return refreshPromise.then((result) => {
    if (disposed || String(route.params.id || '') !== targetId || productStore.detailRequest !== requestId) {
      return result
    }
    onRefreshStatus?.(result, targetId)
    if (result !== 'not-found') syncActiveTab()
    return result
  })
}

async function saveField(field: string, change: ProductHeaderChange) {
  if (disposed || !permissionStore.hasPermission('device/Product:update') || headerSaving.value) return false
  const productId = productStore.current?.id
  if (
    !productId ||
    !['name', 'manufacturer', 'model', 'describe', 'photoUrl', 'classifiedId', 'deviceType'].includes(field)
  )
    return false
  const value = String(change.value ?? '')
  const max = field === 'describe' ? 200 : 64
  if (
    (field === 'name' && !value.trim()) ||
    (['name', 'manufacturer', 'model', 'describe'].includes(field) &&
      (value.length > max ||
        Object.values(change.i18nMessages?.[field] || {}).some((text) => text.length > max)))
  ) {
    onlyMessage(
      $t(
        field === 'name' && !value.trim()
          ? 'Save.index.912481-5'
          : field === 'describe'
          ? 'Save.index.912481-21'
          : 'Save.index.912481-20'
      ),
      'error'
    )
    return false
  }
  if (
    field === 'deviceType' &&
    (productStore.current.accessId ||
      productStore.current.masterProductId ||
      !['device', 'childrenDevice', 'gateway'].includes(value))
  )
    return false
  const patch: Record<string, unknown> = { [field]: value }
  if (change.i18nMessages)
    patch.i18nMessages = { ...productStore.current.i18nMessages, [field]: change.i18nMessages[field] || {} }
  if (field === 'classifiedId') patch.classifiedName = change.classifiedName || ''
  headerSaving.value = true
  headerField.value = field
  try {
    const response = await modify(productId, patch)
    if (response?.status !== 200 || response?.success === false) {
      onlyMessage(productErrorMessage(response, $t('Product.index.660348-19')), 'error')
      return false
    }
    if (!disposed && route.params.id === productId) {
      const accepted = { ...patch }
      if (field === 'deviceType')
        accepted.deviceType = {
          value,
          text: $t(
            {
              device: 'Save.index.912481-11',
              childrenDevice: 'Save.index.912481-13',
              gateway: 'Save.index.912481-15',
            }[value]!
          ),
        }
      if (['name', 'manufacturer', 'model', 'describe'].includes(field))
        accepted[`i18n${field[0].toUpperCase()}${field.slice(1)}`] = value
      if (field === 'classifiedId') accepted.i18nClassifiedName = change.classifiedName || ''
      productStore.setCurrent({ ...productStore.current, ...accepted })
    }
    // 写入成功后读取服务端的枚举和本地化字段，不覆盖已切换产品的摘要。
    try {
      const detailRequest = productStore.detailRequest
      const refreshed = await detail(productId)
      if (!disposed && refreshed?.status === 200 && refreshed?.success !== false && route.params.id === productId && productStore.detailRequest === detailRequest)
        productStore.setCurrent({ ...productStore.current, ...refreshed.result })
    } catch {
      // 已确认的值继续可读，后续正常刷新会补齐服务端展示字段。
    }
    return true
  } catch (error) {
    onlyMessage(productErrorMessage(error, $t('Product.index.660348-19')), 'error')
    return false
  } finally {
    if (!disposed) { headerSaving.value = false; headerField.value = undefined }
  }
}

async function toggleState() {
  if (disposed || headerSaving.value || !permissionStore.hasPermission('device/Product:action')) return
  headerSaving.value = true
  try {
  // 启停继续使用原产品接口，避免摘要壳层引入第二条状态写入路径。
  const productId = productStore.current.id
  const request = productStore.current.state === 1 ? _undeploy : _deploy
  return await request(productId).then((response: { status?: number; success?: boolean; message?: string }) => {
    if (disposed || route.params.id !== productId) return response
    if (response?.status !== 200 || response?.success === false) {
      onlyMessage(productErrorMessage(response, $t('Product.index.660348-19')), 'error')
      return response
    }
    if (request === _deploy && isCreatedProductOnboarding.value) {
      updateProductCreatedGuide(productStore.current.id, { enabled: true })
    }
    onlyMessage($t('Detail.index.478940-12'))
    return refreshCurrent()
  })
  } catch (error) { onlyMessage(productErrorMessage(error, $t('Product.index.660348-19')), 'error') }
  finally { if (!disposed) headerSaving.value = false }
}

async function deleteCurrent() {
  if (disposed || headerSaving.value || !permissionStore.hasPermission('device/Product:delete') || productStore.current.state !== 0) return
  const productId = productStore.current?.id
  if (!productId) return

  headerSaving.value = true
  try {
  return await deleteProduct(productId).then((response: { status?: number; success?: boolean; message?: string }) => {
    if (disposed || route.params.id !== productId) return response
    if (response?.status !== 200 || response?.success === false) {
      onlyMessage(productErrorMessage(response, $t('Product.index.660348-19')), 'error')
      return response
    }
    onlyMessage($t('Product.index.660348-18'))
    backToProductList()
    return response
  })
  } catch (error) { onlyMessage(productErrorMessage(error, $t('Product.index.660348-19')), 'error') }
  finally { if (!disposed) headerSaving.value = false }
}
return { headerSaving, headerField, saveField, toggleState, deleteCurrent, refreshCurrent }
}
