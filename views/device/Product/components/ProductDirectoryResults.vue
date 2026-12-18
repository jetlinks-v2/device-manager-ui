<template>
  <DefineEmptyState>
    <div v-if="list.loading.value" class="product-results__skeleton" :style="{ gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))' }">
      <a-skeleton v-for="n in columns * Math.max(1, Math.ceil(height / cardRowHeight))" :key="n" active :paragraph="{ rows: 3 }" />
    </div>
    <div v-else-if="list.error.value" class="product-results__empty">
      <CloudEmpty :description="t('Product.directory.loadFailed')"><a-button @click="list.loadMore">{{ t('Product.directory.retry') }}</a-button></CloudEmpty>
    </div>
    <div v-else class="product-results__empty"><slot name="empty" /></div>
  </DefineEmptyState>
  <div ref="viewport" class="product-results" role="region" :style="{'--product-card-row-height':`${cardRowHeight}px`}" :aria-label="t('Product.directory.title')" :aria-busy="list.loading.value">
    <VirtualScroll v-if="list.items.value.length" ref="cards" tabindex="0" class="product-results__scroll" :data="rows" :item-height="cardRowHeight" :style="{ height: '0px' }" @scroll="rememberPosition" @reach-bottom="requestMore">
      <template #renderItem="row">
        <div class="product-results__card-row" :style="{ gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))' }">
          <ProductDirectoryCard v-for="p in row.products" :key="p.id" :product="p" :actions="getActions(p)" :can-view-devices="canViewDevices" @view="(id, tab) => emit('view', id, tab)" @devices="emit('devices', $event)" />
        </div>
      </template>
    </VirtualScroll>
    <EmptyState v-else />
    <div class="product-results__footer" aria-live="polite">
      <a-skeleton-input v-if="list.loading.value" active size="small" />
      <a-button v-else-if="list.error.value && list.items.value.length" @click="list.loadMore">{{ t('Product.directory.retry') }}</a-button>
      <a-button v-else-if="list.more.value && list.items.value.length" type="text" @click="list.loadMore">{{ t('Product.directory.loadMore') }}</a-button>
      <span v-else-if="list.items.value.length">{{ t('Product.directory.loaded', { count: list.items.value.length }) }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, ref, watch } from 'vue'
import { createReusableTemplate, useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import VirtualScroll from '@jetlinks-web-core/components/VirtualScroll/index.vue'
import ProductDirectoryCard from './ProductDirectoryCard.vue'
import type { ProductListAction, ProductListQuery } from '../services/productListRequest'
import { useProductDirectory, type ProductDirectoryItem } from '../hooks/useProductDirectory'
const props = defineProps<{ params: ProductListQuery; revision: number; getActions: (p: ProductDirectoryItem) => ProductListAction[]; canViewDevices: boolean }>()
const emit = defineEmits<{ (e: 'view', id: string, tab?: string): void; (e: 'devices', id: string): void; (e: 'total', value: number | undefined): void; (e: 'loading', value: boolean): void }>()
const { t } = useI18n()
const cardRowHeight = 232
const [DefineEmptyState, EmptyState] = createReusableTemplate()
const viewport = ref<HTMLElement>(), cards = ref<{ scrollTo(top: number): void }>()
let readingTop = 0, active = true
function rememberPosition(event: Event) { if (active) readingTop = (event.target as HTMLElement).scrollTop }
onDeactivated(() => { active = false })
onActivated(async () => {
  const top = readingTop
  await nextTick()
  cards.value?.scrollTo(top)
  active = true
})
const { width, height } = useElementSize(viewport)
const list = useProductDirectory(() => props.params)
watch(() => props.revision, () => list.reload())
const columns = computed(() => Math.max(1, Math.floor((width.value + 16) / 312)))
const rows = computed(() => {
  const result: Array<{ id: string; products: ProductDirectoryItem[] }> = []
  for (let i = 0; i < list.items.value.length; i += columns.value)
    result.push({ id: list.items.value[i].id, products: list.items.value.slice(i, i + columns.value) })
  return result
})
function requestMore() { if (!list.error.value) void list.loadMore() }
watch(list.loading, value => emit('loading', value), { immediate: true })
watch(list.total, value => emit('total', value), { immediate: true })
watch([() => list.loading.value, height, columns], async () => {
  await nextTick()
  if (!list.loading.value && rows.value.length && rows.value.length * cardRowHeight < height.value - 44) requestMore()
})
function reload() {
  cards.value?.scrollTo(0)
  list.reload()
}
defineExpose({ reload })
</script>
<style scoped>
.product-results { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; padding-inline: 24px; background: transparent; }
@container (max-width: 768px) {
  .product-results { padding-inline: 16px; }
}
.product-results__scroll { flex: 1; min-width: 0; min-height: 0; }
/* VirtualScroll 在后接底栏时会默认绘制底线。 */
.product-results .product-results__scroll:not(:last-child) { border-bottom: 0; }
.product-results__card-row, .product-results__skeleton { display: grid; gap: var(--space-4); padding-bottom: var(--space-4); box-sizing: border-box; }
.product-results__card-row { height: var(--product-card-row-height); }
.product-results__footer { flex: none; display: grid; place-items: center; height: 44px; box-sizing: border-box; color: var(--ink-3); font-size: var(--fs-12); }
.product-results__empty { min-height: 200px; display: grid; place-items: center; flex: 1; }
.product-results__skeleton { flex: 1; min-height: 0; overflow: hidden; }
.product-results__skeleton > .ant-skeleton {
  height: calc(var(--product-card-row-height) - var(--space-4));
  padding: var(--space-4);
  box-sizing: border-box;
  border: 1px solid var(--shell-border, var(--line));
  border-radius: var(--r-6, 16px);
  background: var(--shell-surface-solid, var(--bg-solid));
}
</style>
