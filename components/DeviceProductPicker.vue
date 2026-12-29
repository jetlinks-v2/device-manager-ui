<template>
  <IotAddDeviceProductStep
    class="device-product-picker"
    compact-meta
    :category-tree="categoryTree"
    :category-loading="categoryLoading"
    :total-product-count="totalProductCount"
    :unclassified-product-count="unclassifiedProductCount"
    :selected-category-id="selectedCategoryId"
    :products="products"
    :selected-product-key="rowKey"
    :filter-terms="filterTerms"
    :total="total"
    :page-index="pageIndex"
    :page-size="pageSize"
    :loading="loading"
    :message="message"
    @select-product="selectProduct"
    @select-category="selectCategory"
    @select-unclassified="selectUnclassified"
    @query-change="loadProducts(true, $event)"
  />
</template>

<script setup lang="ts">
import IotAddDeviceProductStep from '@device-manager-ui/views/device/list/components/IotAddDeviceProductStep.vue'
import type { ProductCategoryTreeNode } from '@device-manager-ui/views/device/Product/components/ProductCategoryTree.vue'
import { useDeviceProductPicker, DeviceProductPickerProps, type DeviceProductPickerEvents } from './useDeviceProductPicker'
const props = defineProps(DeviceProductPickerProps)
const emit = defineEmits<DeviceProductPickerEvents>()
const { categoryTree, categoryLoading, totalProductCount, unclassifiedProductCount, selectedCategoryId, products, filterTerms, total, pageIndex, pageSize, loading, message, loadProducts, selectCategory, selectUnclassified, selectProduct } = useDeviceProductPicker(props, emit)
defineOptions({ name: 'DeviceProductPicker' })
</script>

<style scoped src="./DeviceProductPicker.css"></style>
