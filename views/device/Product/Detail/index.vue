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
          size="auto"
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
import ProductDetailSummary from './components/ProductDetailSummary.vue'
import ProductExportModal from '../components/ProductExportModal.vue'
import PageBack from '@jetlinks-web-core/components/PageBack/index.vue'
import SlantedTabs from '@jetlinks-web-core/components/SlantedTabs'
import { tabs } from './asyncComponent'
import ProductDetailSections from './components/ProductDetailSections.vue'
import { useProductDetailPage } from './hooks/useProductDetailPage'
const { $t, productStore, permissionStore, exportVisible, exporting, openExport, exportProduct, activeTab, activeGroup, tabOptions, sectionTabs,
  handleTabChange, handleGroupChange, canViewDevices, canExportProduct, detailLoadFailed, reloadDetail, jumpDevice, backToProductList,
  headerSaving, headerField, saveField, toggleState, deleteCurrent, activeTabView } = useProductDetailPage()
</script>
<style scoped lang="less" src="./productDetail.less"></style>
