<template>
  <j-page-container :pageHeaderRender="false">
    <DetailWorkspace
      :entity-id="productStore.current.id"
      :status="detailStatus"
      :back-label="$t('Product.detail.backToList')"
      :error-message="$t('Product.directory.loadFailed')"
      :tabs="tabOptions"
      :active-tab="activeGroup"
      skeleton-preset="split"
      :skeleton-tab-count="4"
      body-scroll="none"
      @back="backToProductList"
      @retry="reloadDetail"
      @tab-change="handleGroupChange"
    >
      <template #header>
        <ProductDetailSummary
          v-if="productStore.current?.id"
          :key="productStore.current.id"
          :product="productStore.current"
          :can-update="permissionStore.hasPermission('device/Product:update')"
          :can-action="permissionStore.hasPermission('device/Product:action')"
          :can-delete="permissionStore.hasPermission('device/Product:delete')"
          :export-supported="exportSupported"
          :can-view-devices="canViewDevices"
          :busy="headerSaving"
          :saving-field="headerField"
          :save-field="saveField"
          @export="openExport(productStore.current)"
          @toggle-state="toggleState"
          @delete="deleteCurrent"
          @view-devices="jumpDevice"
        />
      </template>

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

      <template #overlays>
        <ProductExportModal
          v-if="exportSupported"
          v-model:open="exportVisible"
          :loading="exporting"
          @export="exportProduct"
        />
      </template>
    </DetailWorkspace>
  </j-page-container>
</template>

<script setup lang="ts">
import { DetailWorkspace } from '@jetlinks-web-core/components'
import ProductDetailSummary from './components/ProductDetailSummary.vue'
import ProductExportModal from '../components/ProductExportModal.vue'
import { tabs } from './asyncComponent'
import ProductDetailSections from './components/ProductDetailSections.vue'
import { useProductDetailPage } from './hooks/useProductDetailPage'

const {
  $t, productStore, permissionStore, exportVisible, exporting, openExport, exportProduct,
  activeTab, activeGroup, tabOptions, sectionTabs, handleTabChange, handleGroupChange,
  canViewDevices, exportSupported, detailStatus, reloadDetail, jumpDevice, backToProductList,
  headerSaving, headerField, saveField, toggleState, deleteCurrent, activeTabView,
} = useProductDetailPage()
</script>
