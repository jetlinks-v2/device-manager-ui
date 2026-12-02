<template>
  <DefineEmptyState>
    <div v-if="list.loading.value" class="product-results__skeleton" :class="{ 'product-results__skeleton--table': view === 'table' }">
      <a-skeleton v-for="n in view === 'table' ? 1 : 6" :key="n" active :paragraph="{ rows: view === 'table' ? 6 : 3 }" />
    </div>
    <div v-else-if="list.error.value" class="product-results__empty">
      <CloudEmpty :description="t('Product.directory.loadFailed')"><a-button @click="list.loadMore">{{ t('Product.directory.retry') }}</a-button></CloudEmpty>
    </div>
    <div v-else class="product-results__empty"><slot name="empty" /></div>
  </DefineEmptyState>
  <div ref="viewport" class="product-results" :class="{ 'product-results--table': view === 'table' }" role="region" :aria-label="t('Product.directory.title')" :aria-busy="list.loading.value">
    <div v-if="view === 'table'" class="product-results__table" @scroll.capture="tableScrolled">
      <a-config-provider :theme="tableTheme">
        <VirtualTable ref="table" size="middle" row-key="id" :columns="tableColumns" :data-source="list.items.value" :pagination="false"
          :scroll="{ x: tableWidth, y: tableBodyHeight }" :virtual="{ itemHeight: tableRowHeight, overscan: 3, threshold: 1 }"
          :custom-row="() => ({ style: { height: tableRowHeight + 'px' } })" :custom-header-row="() => ({ style: { height: '48px' } })">
          <template #emptyText><EmptyState /></template>
          <template #bodyCell="{ column, record }">
            <div v-if="column.key === 'name'" class="product-results__identity">
              <a-avatar class="product-results__avatar" shape="square" :src="record.photoUrl" :size="42" :aria-label="getI18nText(record, 'name')"><template #icon><ObjectTypeIcon type-id="product" /></template></a-avatar>
              <div>
                <a href="" :title="getI18nText(record, 'name')" @click.prevent="emit('view', record.id)">{{ getI18nText(record, 'name') || record.id }}</a>
                <small :title="record.id">{{ record.id }}</small>
                <span class="product-results__state"><StatusTag appearance="text" :status="record.state === 1 ? 'success' : 'disabled'" :text="t(record.state === 1 ? 'Product.directory.enabled' : 'Product.directory.disabled')" /><span>{{ record.deviceType?.text }}</span></span>
              </div>
            </div>
            <div v-else-if="column.key === 'access'" class="product-results__cell">
              <span>{{ getI18nText(record, 'accessName') || record.transportProtocol || t('Product.directory.noAccess') }}</span>
              <small>{{ getI18nText(record, 'protocolName') }}</small>
            </div>
            <div v-else-if="column.key === 'brand'" class="product-results__cell">
              <SkeletonText v-if="record.informationLoading" :width="120" />
              <span v-else-if="record.informationError" class="product-results__muted">{{ t('Product.directory.informationUnavailable') }}</span>
              <template v-else><span :class="{ 'product-results__muted': !getI18nText(record, 'manufacturer') }">{{ getI18nText(record, 'manufacturer') || t('Product.directory.noBrand') }}</span><small>{{ getI18nText(record, 'model') }}</small></template>
            </div>
            <span v-else-if="column.key === 'category'" class="product-results__muted">{{ getI18nText(record, 'classifiedName') || t('Product.index.660348-42') }}</span>
            <div v-else-if="column.key === 'devices'" class="product-results__count">
              <a-button v-if="canViewDevices && record.deviceCount > 0" type="link" @click="emit('devices', record.id)">{{ number(record.deviceCount) }} {{ t('Product.directory.deviceUnit') }}</a-button>
              <span v-else>{{ record.deviceCount ? t('Product.directory.deviceCount', { count: number(record.deviceCount) }) : t('Product.directory.noDevices') }}</span>
            </div>
          </template>
        </VirtualTable>
      </a-config-provider>
    </div>
    <VirtualScroll v-else-if="list.items.value.length" ref="cards" tabindex="0" class="product-results__scroll" :data="rows" :item-height="280" :style="{ height: '0px' }" @reach-bottom="requestMore">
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
import VirtualTable from '@jetlinks-web-core/components/VirtualTable'
import ObjectTypeIcon from '@jetlinks-web-core/components/IconValue/ObjectTypeIcon.vue'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import ProductDirectoryCard from './ProductDirectoryCard.vue'
import { useProductDirectory, type ProductDirectoryItem } from '../hooks/useProductDirectory'
import { getI18nText } from '../../../../utils/i18n'
const props = defineProps<{ params: Record<string, any>; view: 'cards' | 'table'; getActions: (p: ProductDirectoryItem) => any[]; canViewDevices: boolean }>()
const emit = defineEmits<{ (e: 'view', id: string, tab?: string): void; (e: 'devices', id: string): void; (e: 'total', value: number | undefined): void; (e: 'loading', value: boolean): void }>()
const { t, locale } = useI18n()
const [DefineEmptyState, EmptyState] = createReusableTemplate()
const viewport = ref<HTMLElement>(), table = ref<{ scrollTo(top: number): void }>(), cards = ref<{ scrollTo(top: number): void }>()
const { width, height } = useElementSize(viewport)
const tableRowHeight = 96
const list = useProductDirectory(() => props.params)
const columns = computed(() => Math.max(1, Math.floor((width.value + 16) / 312)))
const rows = computed(() => {
  const result: Array<{ id: string; products: ProductDirectoryItem[] }> = []
  for (let i = 0; i < list.items.value.length; i += columns.value)
    result.push({ id: list.items.value[i].id, products: list.items.value.slice(i, i + columns.value) })
  return result
})
const tableColumns = computed(() => {
  const extra = Math.max(0, width.value - 1060)
  return [
    { key: 'name', title: t('Product.index.660348-7'), width: 300 + extra * .4 },
    { key: 'access', title: t('Product.directory.accessColumn'), width: 220 + extra * .3 },
    { key: 'brand', title: t('Product.index.660348-40'), width: 180 + extra * .2 },
    { key: 'category', title: t('Product.index.660348-36'), width: 180 + extra * .1 },
    { key: 'devices', title: t('Product.directory.devicesColumn'), width: 180, align: 'right' as const },
  ]
})
const tableWidth = computed(() => tableColumns.value.reduce((sum, column) => sum + column.width, 0))
const tableBodyHeight = computed(() => Math.max(1, height.value - 48 - (list.items.value.length ? 44 : 0)))
const tableTheme = { components: { Table: { borderRadiusLG: 0, colorBorderSecondary: 'var(--line)' } } }
const number = (value: number) => new Intl.NumberFormat(locale.value).format(value)
function requestMore() { if (!list.error.value) void list.loadMore() }
function tableScrolled(event: Event) {
  const target = event.target as HTMLElement | null
  if (!target || target.clientHeight <= 0 || target.scrollHeight <= target.clientHeight) return
  if (target.scrollHeight - target.scrollTop - target.clientHeight < tableRowHeight * 2) requestMore()
}
watch(list.loading, value => emit('loading', value), { immediate: true })
watch(list.total, value => emit('total', value), { immediate: true })
watch([() => list.loading.value, height, columns, () => props.view], async () => {
  await nextTick()
  const contentHeight = props.view === 'table' ? list.items.value.length * tableRowHeight : rows.value.length * 280
  const available = props.view === 'table' ? tableBodyHeight.value : height.value - 44
  if (!list.loading.value && rows.value.length && contentHeight < available) requestMore()
})
function reload() {
  table.value?.scrollTo(0)
  cards.value?.scrollTo(0)
  list.reload()
}
defineExpose({ reload })
</script>
<style scoped>
.product-results { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
.product-results__scroll, .product-results__table { flex: 1; min-width: 0; min-height: 0; }
.product-results__card-row { display: grid; gap: var(--space-4); padding: 0 var(--space-4) var(--space-4); height: 280px; }
.product-results:not(.product-results--table) { padding-top: var(--space-4); background: var(--surface-soft, var(--bg-trans-4)); }
.product-results__table small { display: block; font-size: var(--fs-12); color: var(--ink-3); margin-top: var(--space-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.product-results__cell { min-width: 0; }
.product-results__cell > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.product-results__identity { display: flex; gap: var(--space-3); align-items: center; }
.product-results__avatar { flex: none; background: var(--jet-theme-primary-soft); color: var(--jet-theme-primary); border-radius: var(--r-3); }
.product-results__identity > div:last-child { min-width: 0; }
.product-results__identity a { display: block; color: var(--ink-1); font-weight: 500; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.product-results__identity a:hover { color: var(--jet-theme-primary); }
.product-results__state { display: flex; align-items: center; gap: var(--space-2); color: var(--ink-3); font-size: var(--fs-12); }
.product-results__count { font-size: var(--fs-12); color: var(--ink-3); font-variant-numeric: tabular-nums; }
.product-results__count .ant-btn { padding: 0; }
.product-results__muted { color: var(--ink-3); font-size: var(--fs-12); }
.product-results__footer { flex: none; display: grid; place-items: center; height: 44px; box-sizing: border-box; padding-inline: var(--space-3); color: var(--ink-3); font-size: var(--fs-12); border-top: 1px solid var(--line); }
.product-results__empty { min-height: 200px; display: grid; place-items: center; flex: 1; }
.product-results__skeleton { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: var(--space-4); padding: var(--space-4); }
.product-results__skeleton--table { display: block; }
</style>
