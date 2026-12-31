<template>
  <Metadata type="product" :active-key="activeKey" navigation-variant="line"
    :update-permission="updatePermission" @update:active-key="change">
    <template #extra-tabs>
      <a-tab-pane v-if="canMap" key="mapping">
        <template #tab><AIcon type="SwapOutlined" aria-hidden="true" /><span>{{ $t('Detail.index.478940-15') }}</span></template>
        <MetadataMap v-if="activeKey==='mapping'" />
      </a-tab-pane>
      <a-tab-pane v-if="canMapFacility" key="facilityMapping">
        <template #tab><AIcon type="ClusterOutlined" aria-hidden="true" /><span>{{ $t('Product.facilityMapping.title') }}</span></template>
        <ProductFacilityMapping v-if="activeKey === 'facilityMapping'" @edit-model="change('properties')" />
      </a-tab-pane>
    </template>
  </Metadata>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { defineAsyncComponent } from 'vue'
import Metadata from '../../../components/Metadata/index.vue'
import { useProductModelNavigation } from '../hooks/useProductDetailNavigation'
import PageRouteSkeleton from '@jetlinks-web-core/components/PageRouteSkeleton/index.vue'
const MetadataMap = defineAsyncComponent({ loader: () => import('../MetadataMap'), loadingComponent: PageRouteSkeleton, delay: 0 })
const ProductFacilityMapping = defineAsyncComponent({ loader: () => import('./ProductFacilityMapping.vue'), loadingComponent: PageRouteSkeleton, delay: 0 })
const props = defineProps<{ updatePermission?: string | string[] | boolean }>()
const { t: $t } = useI18n()
const { activeKey, canMap, canMapFacility, change } = useProductModelNavigation(() => props.updatePermission)
</script>
