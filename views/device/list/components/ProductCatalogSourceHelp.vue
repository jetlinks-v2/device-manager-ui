<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMenuStore } from '@jetlinks-web-core/store'
import { useProjectRouter } from '@jetlinks-web-core/hooks'
import type { ObjectCatalogEntry } from '@jetlinks-web-core/api/relation-objects'

defineProps<{ entry: ObjectCatalogEntry }>()
const { t } = useI18n()
const menu = useMenuStore()
const router = useProjectRouter()
const productMenu = computed(() => menu.getMenu('device/Product/Detail'))
</script>

<template>
  <div>
    <p class="product-catalog-source__hint">{{ t(entry.memberType === 'tag' ? 'LatestValue.help.tag' : 'LatestValue.help.property') }}</p>
    <router-link v-if="productMenu" class="product-catalog-source__link" :to="router.resolveRoute({ name: productMenu.routeName || 'device/Product/Detail', params: { id: entry.thingId } })">{{ t('LatestValue.help.viewProduct') }}</router-link>
  </div>
</template>

<style scoped>
.product-catalog-source__hint { margin: 0 0 8px; color: var(--ant-color-text-secondary, #666); font-size: 12px; }
</style>
