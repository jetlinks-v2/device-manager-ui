<template>
  <div
    ref="viewport"
    class="product-results"
    :class="{ 'product-results--table': view === 'table' }"
    role="region"
    :aria-label="t('Product.directory.title')"
    :aria-busy="list.loading.value"
  >
    <div v-if="view === 'table'" ref="header" class="product-results__header" role="row">
      <div class="product-results__table-row">
        <span v-for="label in labels" :key="label" role="columnheader">{{ label }}</span>
      </div>
    </div>
    <VirtualScroll
      v-if="list.items.value.length"
      ref="scroll"
      tabindex="0"
      class="product-results__scroll"
      :data="rows"
      :item-height="rowHeight"
      :style="{ height: '0px' }"
      @reach-bottom="list.loadMore"
      @horizontal-scroll="syncHeader"
    >
      <template #renderItem="row">
        <div
          v-if="view === 'cards'"
          class="product-results__card-row"
          :style="{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }"
        >
          <ProductDirectoryCard
            v-for="p in row.products"
            :key="p.id"
            :product="p"
            :actions="getActions(p)"
            :can-view-devices="canViewDevices"
            @view="(id, tab) => emit('view', id, tab)"
            @devices="emit('devices', $event)"
          />
        </div>
        <div v-else class="product-results__table-row" role="row">
          <div class="product-results__identity" role="cell">
            <a-avatar
              class="product-results__avatar"
              shape="square"
              :src="row.products[0].photoUrl"
              :size="42"
              :aria-label="getI18nText(row.products[0], 'name')"
            ><template #icon><ObjectTypeIcon type-id="product" /></template></a-avatar>
            <div>
              <a
                href=""
                :title="getI18nText(row.products[0], 'name')"
                @click.prevent="emit('view', row.id)"
                >{{ getI18nText(row.products[0], 'name') || row.id }}</a
              ><small>{{ row.id }}</small
              ><span class="product-results__state"
                ><StatusTag
                  appearance="text"
                  :status="row.products[0].state === 1 ? 'success' : 'disabled'"
                  :text="t(row.products[0].state === 1 ? 'Product.directory.enabled' : 'Product.directory.disabled')"
                /><span>{{ row.products[0].deviceType?.text }}</span></span
              >
            </div>
          </div>
          <div role="cell">
            <span>{{
              getI18nText(row.products[0], 'accessName') ||
              row.products[0].transportProtocol ||
              t('Product.directory.noAccess')
            }}</span
            ><small>{{ getI18nText(row.products[0], 'protocolName') }}</small>
          </div>
          <div role="cell">
            <a-skeleton-input v-if="row.products[0].informationLoading" active size="small" /><span
              v-else-if="row.products[0].informationError"
              class="product-results__muted"
              >{{ t('Product.directory.informationUnavailable') }}</span
            ><template v-else
              ><span :class="{ 'product-results__muted': !getI18nText(row.products[0], 'manufacturer') }">{{
                getI18nText(row.products[0], 'manufacturer') || t('Product.directory.noBrand')
              }}</span
              ><small>{{ getI18nText(row.products[0], 'model') }}</small></template
            >
          </div>
          <div role="cell" class="product-results__muted">
            {{ getI18nText(row.products[0], 'classifiedName') || t('Product.index.660348-42') }}
          </div>
          <div role="cell" class="product-results__count">
            <a-button
              v-if="canViewDevices && row.products[0].deviceCount > 0"
              type="link"
              @click="emit('devices', row.id)"
              >{{ number(row.products[0].deviceCount) }} {{ t('Product.directory.deviceUnit') }}</a-button
            ><span v-else>{{
              row.products[0].deviceCount
                ? t('Product.directory.deviceCount', { count: number(row.products[0].deviceCount) })
                : t('Product.directory.noDevices')
            }}</span>
          </div>
        </div>
      </template>
      <template #footer
        ><div class="product-results__footer">
          <a-skeleton-input v-if="list.loading.value" active size="small" /><a-button
            v-else-if="list.error.value"
            @click="list.loadMore"
            >{{ t('Product.directory.retry') }}</a-button
          ><a-button v-else-if="list.more.value" type="text" @click="list.loadMore">{{
            t('Product.directory.loadMore')
          }}</a-button
          ><span v-else>{{ t('Product.directory.loaded', { count: list.items.value.length }) }}</span>
        </div></template
      >
    </VirtualScroll>
    <div v-else-if="list.loading.value" class="product-results__skeleton">
      <a-skeleton v-for="n in 6" :key="n" active :paragraph="{ rows: 3 }" />
    </div>
    <div v-else-if="list.error.value" class="product-results__empty">
      <CloudEmpty :description="t('Product.directory.loadFailed')"
        ><a-button @click="list.loadMore">{{ t('Product.directory.retry') }}</a-button></CloudEmpty
      >
    </div>
    <div v-else class="product-results__empty"><slot name="empty" /></div>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import VirtualScroll from '@jetlinks-web-core/components/VirtualScroll/index.vue'
import ObjectTypeIcon from '@jetlinks-web-core/components/IconValue/ObjectTypeIcon.vue'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import ProductDirectoryCard from './ProductDirectoryCard.vue'
import { useProductDirectory, type ProductDirectoryItem } from '../hooks/useProductDirectory'
import { getI18nText } from '../../../../utils/i18n'
const props = defineProps<{
  params: Record<string, any>
  view: 'cards' | 'table'
  getActions: (p: ProductDirectoryItem) => any[]
  canViewDevices: boolean
}>()
const emit = defineEmits<{
  (e: 'view', id: string, tab?: string): void
  (e: 'devices', id: string): void
  (e: 'total', value: number | undefined): void
  (e: 'loading', value: boolean): void
}>()
const { t, locale } = useI18n()
const viewport = ref<HTMLElement>(),
  header = ref<HTMLElement>(),
  scroll = ref<{ scrollTo(top: number): void }>()
const { width, height } = useElementSize(viewport)
const list = useProductDirectory(() => props.params)
const columns = computed(() =>
  props.view === 'table' ? 1 : Math.max(1, Math.floor((width.value + 16) / 312))
)
const rowHeight = computed(() => (props.view === 'cards' ? 280 : 86))
const rows = computed(() => {
  const result: Array<{ id: string; products: ProductDirectoryItem[] }> = []
  for (let i = 0; i < list.items.value.length; i += columns.value)
    result.push({ id: list.items.value[i].id, products: list.items.value.slice(i, i + columns.value) })
  return result
})
const labels = computed(() =>
  [
    'Product.index.660348-7',
    'Product.directory.accessColumn',
    'Product.index.660348-40',
    'Product.index.660348-36',
    'Product.directory.devicesColumn',
  ].map((key) => t(key))
)
const number = (value: number) => new Intl.NumberFormat(locale.value).format(value)
function syncHeader(left: number) {
  if (header.value) header.value.scrollLeft = left
}
watch(list.loading, value => emit('loading', value), { immediate:true })
watch(list.total, (value) => emit('total', value), { immediate: true })
watch([() => list.loading.value, height, columns], async () => {
  await nextTick()
  if (!list.loading.value && !list.error.value && rows.value.length * rowHeight.value < height.value)
    void list.loadMore()
})
function reload() {
  scroll.value?.scrollTo(0)
  list.reload()
}
defineExpose({ reload })
</script>
<style scoped>
.product-results {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.product-results__scroll {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.product-results__card-row {
  display: grid;
  gap: var(--space-4);
  padding: 0 var(--space-4) var(--space-4);
  height: 280px;
}
.product-results:not(.product-results--table) {
  padding-top: var(--space-4);
  background: var(--surface-soft, var(--bg-trans-4));
}
.product-results__header {
  overflow: hidden;
  flex: none;
  background: var(--surface-soft, var(--bg-trans-4));
  border-bottom: 1px solid var(--line);
}
.product-results__table-row {
  display: grid;
  grid-template-columns: minmax(260px, 2fr) minmax(180px, 1.4fr) minmax(160px, 1fr) minmax(130px, 1fr) 120px;
  align-items: center;
  min-width: 900px;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  height: 86px;
  border-bottom: 1px solid var(--line);
  font-size: var(--fs-14);
}
.product-results__header .product-results__table-row {
  height: 40px;
  border: 0;
  color: var(--ink-2);
  font-size: var(--fs-12);
}
.product-results__header .product-results__table-row > span:last-child {
  text-align: end;
}
.product-results__table-row > div {
  min-width: 0;
}
.product-results__table-row small {
  display: block;
  font-size: var(--fs-12);
  color: var(--ink-3);
  margin-top: var(--space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.product-results__identity {
  display: flex;
  gap: var(--space-3);
  align-items: center;
}
.product-results__avatar {
  flex: none;
  background: var(--jet-theme-primary-soft);
  color: var(--jet-theme-primary);
  border-radius: var(--r-3);
}
.product-results__identity > div:last-child {
  min-width: 0;
}
.product-results__identity a {
  display: block;
  color: var(--ink-1);
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.product-results__identity a:hover {
  color: var(--jet-theme-primary);
}
.product-results__state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--ink-3);
  font-size: var(--fs-12);
}
.product-results__count {
  text-align: end;
  font-size: var(--fs-12);
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.product-results__count .ant-btn {
  padding: 0;
}
.product-results__muted {
  color: var(--ink-3);
  font-size: var(--fs-12);
}
.product-results__footer {
  padding: var(--space-3);
  text-align: center;
  color: var(--ink-3);
  font-size: var(--fs-12);
}
.product-results__empty {
  flex: 1;
  min-height: 200px;
  display: grid;
  place-items: center;
}
.product-results__skeleton {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
  gap: var(--space-4);
  padding: var(--space-4);
}
</style>
