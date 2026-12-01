<template>
  <j-page-container :pageHeaderRender="false">
    <PageChrome>
      <PageBack :label="$t('Product.detail.backToList')" @back="backToProductList" />
    </PageChrome>
    <FullPage class="product-detail-page" flex transparent-background :padding="0">
      <section class="product-detail-page__workspace">
        <div class="product-detail-page__header">
        <a-alert v-if="detailLoadFailed" type="error" :message="$t('Product.directory.loadFailed')" show-icon>
          <template #action><a-button size="small" @click="reloadDetail">{{ $t('Product.directory.retry') }}</a-button></template>
        </a-alert>
        <ProductDetailSummary
          v-if="productStore.current?.id"
          :product="productStore.current"
          :can-update="permissionStore.hasPermission('device/Product:update')"
          :can-action="permissionStore.hasPermission('device/Product:action')"
          :can-delete="permissionStore.hasPermission('device/Product:delete')"
          :can-export="canExportProduct"
          :can-view-devices="canViewDevices"
          :busy="headerSaving"
          :saving-field="headerField"
          :save-field="saveField"
          @export="openExport(productStore.current)"
          @toggle-state="toggleState"
          @delete="deleteCurrent"
          @view-devices="jumpDevice"
        />

        <a-skeleton v-else-if="!detailLoadFailed" active class="product-detail-page__skeleton" />
        <SlantedTabs
          class="product-detail-page__tabs"
          :active-key="activeGroup"
          :options="tabOptions"
          size="default"
          flush
          @change="handleGroupChange(String($event))"
        />
        </div>
        <ProductDetailSections :tabs="sectionTabs" :active-key="activeTab" @change="handleTabChange">
          <component
            ref="activeTabView"
            :key="productStore.current.id"
            :is="tabs[activeTab]"
            v-if="tabs[activeTab] && productStore.current?.id"
            type="product"
            :update-permission="permissionStore.hasPermission('device/Product:update')"
            @view-devices="jumpDevice"
          />
        </ProductDetailSections>
      </section>
    </FullPage>
    <ProductExportModal
      v-if="canExportProduct"
      v-model:open="exportVisible"
      :loading="exporting"
      @export="exportProduct"
    />
  </j-page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, provide } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useProductStore } from '../../../../store/product'
import { _deploy, _undeploy, deleteProduct, modify, detail } from '../../../../api/product'
import { encodeConditionFilterQuery } from '@jetlinks-web-core/components/ConditionFilter'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { useRouterParams } from '@jetlinks-web/hooks'
import { EventEmitter, onlyMessage } from '@jetlinks-web/utils'
import { useAuthStore } from '@jetlinks-web-core/store'
import { getDeviceListFilterFields } from '../../../../deviceListFilter'
import ProductDetailSummary, { type ProductHeaderChange } from './components/ProductDetailSummary.vue'
import ProductExportModal from '../components/ProductExportModal.vue'
import { useProductTransfer } from '../hooks/useProductTransfer'
import PageBack from '@jetlinks-web-core/components/PageBack/index.vue'
import SlantedTabs from '@jetlinks-web-core/components/SlantedTabs'
import { tabs } from './asyncComponent'
import ProductDetailSections from './components/ProductDetailSections.vue'
import { useProductDetailNavigation } from './hooks/useProductDetailNavigation'
import { hasProductCreatedGuide, updateProductCreatedGuide } from '../hooks/useProductCreatedGuide'
import { Modal } from 'ant-design-vue'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useProductDetailLoad } from './hooks/useProductDetailLoad'
import { createProductCodecSupport, productCodecSupportKey } from './DataAnalysis/useProductCodec'
import { supportsProductCodec } from './detailTabs'

const { t: $t } = useI18n()
const route = useRoute()
const router = useRouter()
const routerParams = useRouterParams()
const productStore = useProductStore()
const permissionStore = useAuthStore()
const menuStore = useMenuStore()
const headerSaving = ref(false)
const headerField = ref<string>()
const { exportVisible, exporting, openExport, exportProduct } = useProductTransfer()
const productCodecSupport = createProductCodecSupport()
provide(productCodecSupportKey, productCodecSupport)
const { activeTab, activeGroup, tabOptions, sectionTabs, visibleTabs, syncActiveTab, handleTabChange, handleGroupChange } = useProductDetailNavigation(productCodecSupport)
watch(() => productStore.current?.id === route.params.id && supportsProductCodec(productStore.current), supported => {
  if (supported) void productCodecSupport.load().catch(() => {})
}, { immediate: true })
watch(visibleTabs, () => syncActiveTab(route.query.tab ?? activeTab.value))
const activeTabView = ref<{ openAccessSelector?: () => void }>()
let openingAccessGuide = false
const canViewDevices = computed(() => menuStore.hasMenu('iot-user-device-list'))
const canExportProduct = computed(
  () =>
    (!isProjectRuntime() || isPrivateDeployment()) && permissionStore.hasPermission('device/Product:export')
)
const isCreatedProductOnboarding = computed(
  () =>
    (!isProjectRuntime() || isPrivateDeployment()) &&
    route.query.onboarding === 'product-created' &&
    hasProductCreatedGuide(typeof route.params.id === 'string' ? route.params.id : undefined)
)

const { failed: detailLoadFailed, load: reloadDetail } = useProductDetailLoad(() => syncActiveTab(route.query.tab ?? routerParams.params?.value.tab))

function refreshCurrent() {
  // 保存或启停后只刷新当前产品摘要，不重置用户正在查看的一级入口。
  return productStore.refresh(route.params.id as string).then(() => syncActiveTab())
}

async function saveField(field: string, change: ProductHeaderChange) {
  if (!permissionStore.hasPermission('device/Product:update') || headerSaving.value) return false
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
    if (response.status !== 200) return false
    if (route.params.id === productId) {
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
      if (refreshed.status === 200 && route.params.id === productId && productStore.detailRequest === detailRequest)
        productStore.setCurrent({ ...productStore.current, ...refreshed.result })
    } catch {
      // 已确认的值继续可读，后续正常刷新会补齐服务端展示字段。
    }
    return true
  } catch (error: any) {
    onlyMessage(error?.response?.data?.message || error?.message || $t('Product.index.660348-19'), 'error')
    return false
  } finally {
    headerSaving.value = false
    headerField.value = undefined
  }
}

function toggleState() {
  // 启停继续使用原产品接口，避免摘要壳层引入第二条状态写入路径。
  const request = productStore.current.state === 1 ? _undeploy : _deploy
  return request(productStore.current.id).then((response: any) => {
    if (response?.status === 200) {
      if (request === _deploy && isCreatedProductOnboarding.value) {
        updateProductCreatedGuide(productStore.current.id, { enabled: true })
      }
      onlyMessage($t('Detail.index.478940-12'))
      return refreshCurrent()
    }
    return response
  })
}

function deleteCurrent() {
  const productId = productStore.current?.id
  if (!productId) return

  return deleteProduct(productId).then((response: any) => {
    if (response?.status === 200) {
      onlyMessage($t('Product.index.660348-18'))
      backToProductList()
      return response
    }

    onlyMessage($t('Product.index.660348-19'), 'error')
    return response
  })
}

function jumpDevice() {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!canViewDevices.value || !productId) return

  // SaaS Runtime 已将原 device/Instance 菜单替换为统一设备入口；沿用产品 ID 的精确筛选语义。
  menuStore.jumpPage('iot-user-device-list', {
    query: {
      type: 'device',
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

function returnToCreatedProductGuide() {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!productId) return
  menuStore.jumpPage('device/Product', { query: { productOnboarding: 'resume', productId } })
}

/** Handles the only two transitions that may interrupt a newly-created product's detail workflow. */
function promptEnableProduct() {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!productId || !isCreatedProductOnboarding.value) return
  Modal.confirm({
    title: $t('DialogTips.index.379211-29'),
    content: $t('DialogTips.index.379211-30'),
    okText: $t('DialogTips.index.379211-27'),
    cancelText: $t('DialogTips.index.379211-17'),
    onOk: () =>
      _deploy(productId).then(async (response: any) => {
        if (response?.status !== 200) return response
        updateProductCreatedGuide(productId, { enabled: true })
        await refreshCurrent()
        returnToCreatedProductGuide()
        return response
      }),
    onCancel: returnToCreatedProductGuide,
  })
}

function handleAccessConfigured(data: { id?: string }) {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!productId || data?.id !== productId || !isCreatedProductOnboarding.value) return
  updateProductCreatedGuide(productId, { accessConfigured: true })
  Modal.confirm({
    title: $t('DialogTips.index.379211-31'),
    content: $t('DialogTips.index.379211-32'),
    okText: $t('DialogTips.index.379211-20'),
    cancelText: $t('DialogTips.index.379211-17'),
    onOk: () => handleTabChange('Metadata'),
    onCancel: returnToCreatedProductGuide,
  })
}

function handleMetadataChanged(data: { type?: string; id?: string }) {
  const productId = typeof route.params.id === 'string' ? route.params.id : productStore.current?.id
  if (!productId || data?.type !== 'product' || data.id !== productId || !isCreatedProductOnboarding.value)
    return
  updateProductCreatedGuide(productId, { metadataSaved: true })
  promptEnableProduct()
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

watch(
  [() => route.query.guide, activeTab, activeTabView, () => productStore.current?.id],
  async ([guide, tab, view, productId]) => {
    if (guide === 'enable-product' && productId && isCreatedProductOnboarding.value) {
      const { guide: _guide, ...query } = route.query
      await router.replace({ query })
      promptEnableProduct()
      return
    }
    if (
      guide !== 'configure-access' ||
      tab !== 'Device' ||
      !productId ||
      !view?.openAccessSelector ||
      openingAccessGuide
    )
      return

    // Route intent is consumed only once the async access tab exposes its stable command.
    openingAccessGuide = true
    try {
      await nextTick()
      // Leave the product summary visible briefly before presenting the next configuration step.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 350))
      if (route.query.guide !== 'configure-access') return
      view.openAccessSelector()
      const { guide: _guide, ...query } = route.query
      await router.replace({ query })
    } finally {
      openingAccessGuide = false
    }
  },
  { flush: 'post' }
)

onMounted(async () => {
  EventEmitter.subscribe(['ProductAccessConfigured'], handleAccessConfigured)
  EventEmitter.subscribe(['MetadataChanged'], handleMetadataChanged)
})

onBeforeUnmount(() => {
  EventEmitter.unSubscribe(['ProductAccessConfigured'], handleAccessConfigured)
  EventEmitter.unSubscribe(['MetadataChanged'], handleMetadataChanged)
})
</script>

<style scoped lang="less">
.product-detail-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  height: 100%;
  min-height: 0;
}

.product-detail-page__workspace {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  background: var(--jet-theme-bg-container);
}
.product-detail-page__header {
  position: relative;
  z-index: 2;
  flex: none;
  min-width: 0;
}
.product-detail-page__tabs {
  --slanted-tabs-padding-inline: var(--space-4);
  --slanted-tabs-background: color-mix(in srgb, var(--bg-sunken) 65%, var(--jet-theme-bg-container));
  --slanted-tabs-border-color: var(--line);
  --slanted-tabs-top-line-color: var(--line);
  --slanted-tabs-active-bg: var(--jet-theme-bg-container);
  --slanted-tabs-inactive-bg: transparent;
  --slanted-tabs-active-color: var(--jet-theme-primary);
}
.product-detail-page__skeleton {
  padding: var(--space-4);
}

</style>
