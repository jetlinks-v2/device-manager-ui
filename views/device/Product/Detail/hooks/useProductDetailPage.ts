import { computed, provide, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useProductStore } from '../../../../../store/product'
import { encodeConditionFilterQuery } from '@jetlinks-web-core/components/ConditionFilter'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { useRouterParams } from '@jetlinks-web/hooks'
import { useAuthStore } from '@jetlinks-web-core/store'
import { getProductDeviceListMenuCode } from '../../../../../deviceListProvider'
import { getDeviceListFilterFields } from '../../../../../deviceListFilter'
import { useProductTransfer } from '../../hooks/useProductTransfer'
import { useProductDetailNavigation } from './useProductDetailNavigation'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useProductDetailLoad } from './useProductDetailLoad'
import { createProductCodecSupport, productCodecSupportKey } from '../DataAnalysis/useProductCodec'
import { supportsProductCodec } from '../detailTabs'
import { useProductHeaderActions } from './useProductHeaderActions'
import { useProductDetailOnboarding } from './useProductDetailOnboarding'

/** 详情容器组合读取、导航、摘要操作和创建引导，页面只绑定状态。 */
export function useProductDetailPage() {
const { t: $t } = useI18n()
const route = useRoute()
const routerParams = useRouterParams()
const productStore = useProductStore()
const permissionStore = useAuthStore()
const menuStore = useMenuStore()
const { exportVisible, exporting, openExport, exportProduct } = useProductTransfer()
const productCodecSupport = createProductCodecSupport()
provide(productCodecSupportKey, productCodecSupport)
const { activeTab, activeGroup, tabOptions, sectionTabs, visibleTabs, syncActiveTab, handleTabChange, handleGroupChange } = useProductDetailNavigation(productCodecSupport)
watch(() => productStore.current?.id === route.params.id && supportsProductCodec(productStore.current), supported => {
  if (supported) void productCodecSupport.load().catch(() => {})
}, { immediate: true })
watch(visibleTabs, () => syncActiveTab(route.query.tab ?? activeTab.value))
const listMenu = computed(() => getProductDeviceListMenuCode(productStore.current?.accessProvider))
const canViewDevices = computed(() => menuStore.hasMenu(listMenu.value))
const canExportProduct = computed(() => (!isProjectRuntime() || isPrivateDeployment()) && permissionStore.hasPermission('device/Product:export'))
const { failed: detailLoadFailed, load: reloadDetail } = useProductDetailLoad(() => syncActiveTab(route.query.tab ?? routerParams.params?.value.tab))
const header = useProductHeaderActions(syncActiveTab, backToProductList, () => onboarding.isCreatedProductOnboarding.value)
const onboarding = useProductDetailOnboarding(activeTab, handleTabChange, header.refreshCurrent)
function jumpDevice() {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!canViewDevices.value || !productId) return

  menuStore.jumpPage(listMenu.value, {
    query: {
      q: encodeConditionFilterQuery(
        [{ column: 'productId', termType: 'eq', value: productId }],
        getDeviceListFilterFields()
      ),
    },
  })
}

function backToProductList() {
  // 通过菜单编码返回，兼容资源中心下产品列表的实际注册路径。
  menuStore.jumpPage('device/Product')
}

watch(
  () => productStore.current,
  () => syncActiveTab(route.query.tab ?? activeTab.value),
  { deep: true }
)

// 引导入口通过标准 query 指定物模型页；同一详情页复用时也要响应 query 中的 Tab 变化。
watch(
  () => route.query.tab,
  (tab) => {
    syncActiveTab(tab)
  }
)


return { $t, productStore, permissionStore, exportVisible, exporting, openExport, exportProduct, activeTab, activeGroup, tabOptions, sectionTabs,
  handleTabChange, handleGroupChange, canViewDevices, canExportProduct, detailLoadFailed, reloadDetail, jumpDevice, backToProductList,
  ...header, ...onboarding }
}
