<template>
  <DefineEmptyState>
    <div v-if="list.loading.value" class="product-results__skeleton">
      <a-skeleton v-for="n in 6" :key="n" active :paragraph="{ rows: 3 }" />
    </div>
    <div v-else-if="list.error.value" class="product-results__empty">
      <CloudEmpty :description="t('Product.directory.loadFailed')"><a-button @click="list.loadMore">{{ t('Product.directory.retry') }}</a-button></CloudEmpty>
    </div>
    <div v-else class="product-results__empty"><slot name="empty" /></div>
  </DefineEmptyState>
  <div ref="viewport" class="product-results" role="region" :aria-label="t('Product.directory.title')" :aria-busy="list.loading.value">
    <VirtualScroll v-if="list.items.value.length" ref="cards" tabindex="0" class="product-results__scroll" :data="rows" :item-height="280" :style="{ height: '0px' }" @reach-bottom="requestMore">
      <template #renderItem="row">
        <div class="product-results__card-row" :style="{ gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))' }">
          <ProductDirectoryCard v-for="p in row.products" :key="p.id" :product="p" :actions="getActions(p)" :can-view-devices="canViewDevices" @view="(id, tab) => emit('view', id, tab)" @devices="emit('devices', $event)" />
        </div>
      </template>
    </VirtualScroll>
    <EmptyState v-else />
    <div v-if="list.items.value.length" class="product-results__footer" aria-live="polite">
      <a-skeleton-input v-if="list.loading.value" active size="small" />
      <a-button v-else-if="list.error.value" @click="list.loadMore">{{ t('Product.directory.retry') }}</a-button>
      <a-button v-else-if="list.more.value" type="text" @click="list.loadMore">{{ t('Product.directory.loadMore') }}</a-button>
      <span v-else>{{ t('Product.directory.loaded', { count: list.items.value.length }) }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { createReusableTemplate, useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import VirtualScroll from '@jetlinks-web-core/components/VirtualScroll/index.vue'
import ProductDirectoryCard from './ProductDirectoryCard.vue'
import { useProductDirectory, type ProductDirectoryItem } from '../hooks/useProductDirectory'
const props = defineProps<{ params: Record<string, any>; getActions: (p: ProductDirectoryItem) => any[]; canViewDevices: boolean }>()
const emit = defineEmits<{ (e: 'view', id: string, tab?: string): void; (e: 'devices', id: string): void; (e: 'total', value: number | undefined): void; (e: 'loading', value: boolean): void }>()
const { t } = useI18n()
const [DefineEmptyState, EmptyState] = createReusableTemplate()
const viewport = ref<HTMLElement>(), cards = ref<{ scrollTo(top: number): void }>()
const { width, height } = useElementSize(viewport)
const list = useProductDirectory(() => props.params)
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
  if (!list.loading.value && rows.value.length && rows.value.length * 280 < height.value - 44) requestMore()
})
function reload() {
  cards.value?.scrollTo(0)
  list.reload()
}
defineExpose({ reload })
</script>
<style scoped>
.product-results { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
.product-results__scroll { flex: 1; min-width: 0; min-height: 0; }
.product-results__card-row { display: grid; gap: var(--space-4); padding: 0 var(--space-4) var(--space-4); height: 280px; }
.product-results { padding-top: var(--space-4); background: var(--surface-soft, var(--bg-trans-4)); }
.product-results__footer { flex: none; display: grid; place-items: center; height: 44px; box-sizing: border-box; padding-inline: var(--space-3); color: var(--ink-3); font-size: var(--fs-12); border-top: 1px solid var(--line); }
.product-results__empty { min-height: 200px; display: grid; place-items: center; flex: 1; }
.product-results__skeleton { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: var(--space-4); padding: var(--space-4); }
</style>
