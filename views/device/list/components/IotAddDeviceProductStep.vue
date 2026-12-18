<template>
  <section class="add-device-product-picker">
    <ProductCategoryTree
      class="add-device-product-picker__categories"
      :tree-data="categoryTree"
      :active-id="selectedCategoryId"
      :loading="categoryLoading"
      :total-product-count="totalProductCount"
      :unclassified-product-count="unclassifiedProductCount"
      @select="emit('select-category', $event)"
      @select-unclassified="emit('select-unclassified')"
    />
    <section class="add-device-product-picker__content">
      <IotDeviceAssetSearchBar
        :filter-fields="filterFields"
        :common-filter-fields="commonFilterFields"
        :filter-terms="filterTerms"
        :placeholder="$t('IotDeviceList.add.productSearch')"
        @update:filter-terms="handleFilterTermsUpdate"
        @search="handleFilterSearch"
      />
      <p v-if="message" class="add-device__inline-message">{{ message }}</p>
      <a-spin :spinning="loading">
        <div v-if="products.length" class="add-device-library__grid">
          <IotAddDeviceLibraryCard
            v-for="product in products"
            :key="product.id"
            :template="product"
            :selected="product.id === selectedProductKey"
            :compact-meta="compactMeta"
            @select="emit('select-product', $event)"
          />
        </div>
        <CloudEmpty v-else class="add-device-library__empty" :description="$t('IotDeviceList.add.productEmpty')" />
        <div v-if="total > pageSize" class="add-device-library__pager">
          <a-pagination
            :current="pageIndex + 1"
            size="default"
            :total="total"
            :page-size="pageSize"
            :disabled="loading"
            :show-size-changer="false"
            :show-quick-jumper="false"
            :show-total="undefined"
            @change="handlePageChange"
          />
        </div>
      </a-spin>
    </section>
  </section>
</template>

<script setup lang="ts">
import ProductCategoryTree, { type ProductCategoryTreeNode } from '@device-manager-ui/views/device/Product/components/ProductCategoryTree.vue'
import IotAddDeviceLibraryCard from './IotAddDeviceLibraryCard.vue'
import IotDeviceAssetSearchBar from './IotDeviceAssetSearchBar.vue'
import { useIotAddDeviceProductStep, IotAddDeviceProductStepProps, type IotAddDeviceProductStepEvents } from './useIotAddDeviceProductStep'
const props = defineProps(IotAddDeviceProductStepProps)
const emit = defineEmits<IotAddDeviceProductStepEvents>()
const { $t, filterTerms, filterFields, commonFilterFields, handleFilterTermsUpdate, handleFilterSearch, handlePageChange } = useIotAddDeviceProductStep(props, emit)
</script>

<style scoped src="./IotAddDeviceDrawer.css"></style>
