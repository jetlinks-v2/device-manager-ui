<template>
  <Metadata type="product" :active-key="activeKey" navigation-variant="line"
    :update-permission="updatePermission" @update:active-key="change">
    <template #extra-tabs>
      <a-tab-pane v-if="canMap" key="mapping">
        <template #tab><AIcon type="SwapOutlined" aria-hidden="true" /><span>{{ $t('Detail.index.478940-15') }}</span></template>
        <MetadataMap />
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
defineProps<{ updatePermission?: string | string[] | boolean }>()
const { t: $t } = useI18n()
const { activeKey, canMap, change } = useProductModelNavigation()
</script>
