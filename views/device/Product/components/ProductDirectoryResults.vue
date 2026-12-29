<template>
  <DefineIdentity v-slot="{ record }">
    <div class="product-results__identity-cell">
      <a-avatar
        class="product-results__avatar"
        shape="square"
        :src="photoSrc(record) || undefined"
        :load-error="() => handlePhotoError(record)"
        :size="36"
        :aria-label="productDisplayName(record)"
      >
        <template #icon><ObjectTypeIcon type-id="product" /></template>
      </a-avatar>
      <div class="product-results__identity">
        <div class="product-results__name-row">
          <a-tooltip :title="productDisplayName(record)">
            <a-button
              type="link"
              class="product-results__name"
              data-translate
              @click="emit('view', record.id)"
            >{{ productDisplayName(record) }}</a-button>
          </a-tooltip>
          <RegistryComponent page-code="device/Product" code="name-badges" :record="record" />
        </div>
        <a-tooltip :title="record.id"><small>{{ record.id }}</small></a-tooltip>
      </div>
    </div>
  </DefineIdentity>
  <DefineState v-slot="{ record }">
    <div class="product-results__state">
      <StatusTag
        class="product-results__state-tag"
        :status="record.state === 1 ? 'success' : 'disabled'"
        :text="t(record.state === 1 ? 'Product.directory.enabled' : 'Product.directory.disabled')"
        :bordered="false"
      />
      <a-tooltip v-if="!splitDeviceType && record.deviceType?.text" :title="record.deviceType.text">
        <small class="product-results__type-sub">
          <AIcon :type="getIotDeviceTypeIcon(record.deviceType?.value)" />
          <span>{{ record.deviceType.text }}</span>
        </small>
      </a-tooltip>
    </div>
  </DefineState>
  <DefineAccess v-slot="{ record }">
    <div class="product-results__metadata">
      <a-tooltip :title="accessHint(record)">
        <span class="product-results__access-main" :class="{ 'is-unconfigured': !productAccessName(record) }">
          <AIcon :type="detailMetaIcons.access" />
          <span>{{ productAccessName(record) || t('Product.directory.noAccess') }}</span>
        </span>
      </a-tooltip>
      <a-tooltip v-if="productProtocolName(record)" :title="productProtocolName(record)">
        <small>{{ productProtocolName(record) }}</small>
      </a-tooltip>
    </div>
  </DefineAccess>
  <DefineBrandModel v-slot="{ record, field }">
    <SkeletonText v-if="record.informationLoading" :width="field ? 68 : 96" :height="14" />
    <a-tooltip v-else :title="infoText(record, field)">
      <span
        class="product-results__field"
        :class="{ 'is-unconfigured': record.informationError || !infoRaw(record, field) }"
      >{{ infoText(record, field) }}</span>
    </a-tooltip>
  </DefineBrandModel>
  <DefineDevices v-slot="{ record }">
    <a-button
      v-if="canViewDevices(record.accessProvider) && record.deviceCount > 0"
      type="link"
      class="product-results__devices-link"
      @click="emit('devices', record.id, record.accessProvider)"
    >
      <strong>{{ number(record.deviceCount) }}</strong>
      <span>{{ t('Product.directory.deviceUnit', record.deviceCount) }}</span>
    </a-button>
    <span v-else class="product-results__devices-text" :class="{ 'is-zero': !record.deviceCount }">
      {{
        record.deviceCount
          ? number(record.deviceCount) + ' ' + t('Product.directory.deviceUnit', record.deviceCount)
          : t('Product.directory.noDevices')
      }}
    </span>
  </DefineDevices>
  <DefineRowActions v-slot="{ record }">
    <TableActions>
      <TableActionsItem v-for="action in inlineActions(record)" :key="action.key" common>
        <j-permission-button
          type="link"
          :has-permission="action.permission || `device/Product:${action.key}`"
          :disabled="action.disabled"
          :tooltip="action.tooltip"
          :aria-label="action.text"
          @click="action.onClick?.(record, $event)"
        >
          <AIcon :type="action.icon" />
        </j-permission-button>
      </TableActionsItem>
      <TableActionsItem>
        <a-button type="text" @click="emit('view', record.id, 'Metadata')">
          <template #icon><AIcon type="ApartmentOutlined" /></template>
          {{ t('Detail.index.478940-10') }}
        </a-button>
      </TableActionsItem>
      <TableActionsItem>
        <a-button type="text" @click="emit('view', record.id, 'Device')">
          <template #icon><AIcon :type="detailMetaIcons.access" /></template>
          {{ t('Detail.index.478940-11') }}
        </a-button>
      </TableActionsItem>
      <TableActionsItem
        v-for="action in overflowActions(record)"
        :key="action.key"
        :separated="action.key === 'delete'"
      >
        <j-permission-button
          type="text"
          :has-permission="action.permission || `device/Product:${action.key}`"
          :disabled="action.disabled"
          :tooltip="actionTooltip(action)"
          :pop-confirm="action.popConfirm"
          :danger="action.key === 'delete'"
          @click="action.onClick?.(record, $event)"
        >
          <template #icon><AIcon :type="action.icon" /></template>
          {{ action.text }}
        </j-permission-button>
      </TableActionsItem>
    </TableActions>
  </DefineRowActions>
  <DefineEmptyState>
    <div class="product-results__empty">
      <a-skeleton v-if="list.loading.value" active :title="false" :paragraph="{ rows: 6 }" />
      <CloudEmpty v-else-if="list.error.value" :description="t('Product.directory.loadFailed')">
        <a-button @click="list.loadMore">{{ t('Product.directory.retry') }}</a-button>
      </CloudEmpty>
      <slot v-else name="empty" />
    </div>
  </DefineEmptyState>
  <div
    class="product-results"
    role="region"
    :style="{ '--product-card-row-height': `${cardRowHeight}px` }"
    :aria-label="t('Product.directory.title')"
    :aria-busy="list.loading.value"
  >
    <div ref="viewport" class="product-results__viewport" @scroll.capture="handleScroll">
      <template v-if="compact">
        <VirtualScroll
          v-if="list.items.value.length"
          ref="cards"
          tabindex="0"
          class="product-results__scroll"
          :data="list.items.value"
          :item-height="cardRowHeight"
          :style="{ height: '0px' }"
          @reach-bottom="requestMore"
        >
          <template #renderItem="product">
            <div class="product-results__card-row">
              <ProductDirectoryCard
                :product="product"
                :actions="getActions(product)"
                :can-view-devices="canViewDevices(product.accessProvider)"
                @view="(id, tab) => emit('view', id, tab)"
                @devices="emit('devices', $event, product.accessProvider)"
              />
            </div>
          </template>
        </VirtualScroll>
        <EmptyState v-else />
      </template>
      <a-config-provider v-else :theme="tableTheme">
        <VirtualTable
          ref="table"
          size="middle"
          row-key="id"
          :columns="columns"
          :data-source="list.items.value"
          :pagination="false"
          :scroll="{ x: tableWidth, y: bodyHeight }"
          :virtual="{ itemHeight: tableRowHeight, overscan: 3, threshold: 1 }"
          :custom-row="() => ({ style: { height: `${tableRowHeight}px` } })"
          :custom-header-row="() => ({ style: { height: `${headerHeight}px` } })"
        >
          <template #emptyText><EmptyState /></template>
          <template #bodyCell="{ column, record }">
            <Identity v-if="column.key === 'name'" :record="record" />
            <State v-else-if="column.key === 'state'" :record="record" />
            <a-tooltip
              v-else-if="column.key === 'deviceType'"
              :title="record.deviceType?.text || '—'"
            >
              <span class="product-results__device-type">
                <AIcon :type="getIotDeviceTypeIcon(record.deviceType?.value)" />
                <span>{{ record.deviceType?.text || '—' }}</span>
              </span>
            </a-tooltip>
            <Access v-else-if="column.key === 'access'" :record="record" />
            <div v-else-if="column.key === 'attributes'" class="product-results__metadata">
              <BrandModel :record="record" />
              <a-tooltip :title="productClassification(record) || t('Product.index.660348-42')">
                <small>{{ productClassification(record) || t('Product.index.660348-42') }}</small>
              </a-tooltip>
            </div>
            <BrandModel v-else-if="column.key === 'brandModel'" :record="record" />
            <BrandModel
              v-else-if="column.key === 'manufacturer' || column.key === 'model'"
              :record="record"
              :field="column.key"
            />
            <a-tooltip
              v-else-if="column.key === 'classification'"
              :title="productClassification(record) || t('Product.index.660348-42')"
            >
              <span
                class="product-results__field"
                :class="{ 'is-unconfigured': !productClassification(record) }"
              >{{ productClassification(record) || t('Product.index.660348-42') }}</span>
            </a-tooltip>
            <Devices v-else-if="column.key === 'devices'" :record="record" />
            <RowActions v-else-if="column.key === 'action'" :record="record" />
          </template>
        </VirtualTable>
      </a-config-provider>
    </div>
    <div class="product-results__footer" aria-live="polite">
      <span v-if="list.total.value !== undefined">
        {{ t('Product.directory.loadedCount', { loaded: number(list.items.value.length), total: number(list.total.value) }) }}
      </span>
      <SkeletonText v-else-if="list.loading.value" :width="104" />
      <span v-else-if="list.items.value.length">
        {{ t('Product.directory.loaded', { count: number(list.items.value.length) }) }}
      </span>
      <span v-else />
      <div class="product-results__load-action">
        <span v-if="list.error.value && list.items.value.length" role="alert" class="product-results__append-error">
          {{ t('Product.directory.loadFailed') }}
        </span>
        <span v-else-if="!list.more.value && list.items.value.length">
          {{ t('UnifiedDeviceList.allLoaded') }}
        </span>
        <a-button
          v-if="(list.more.value || list.error.value) && list.items.value.length"
          type="link"
          :loading="list.loading.value"
          @click="list.loadMore"
        >{{ t(list.error.value ? 'Product.directory.retry' : 'Product.directory.loadMore') }}</a-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { getFileReadUrl, getFileReadFallbackUrl } from '@jetlinks-web-core/services/file-address'
import type { FileReadImageState } from '@jetlinks-web-core/hooks/useFileReadImage'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRetainedScroll } from '@jetlinks-web-core/hooks/useRetainedScroll'
import type { ThemeConfig } from 'ant-design-vue/es/config-provider/context'
import { createReusableTemplate, useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { VirtualTable } from '@jetlinks-web-core/components'
import VirtualScroll from '@jetlinks-web-core/components/VirtualScroll/index.vue'
import TableActions, { TableActionsItem } from '@jetlinks-web-core/components/TableActions'
import JPermissionButton from '@jetlinks-web-core/components/PermissionButton'
import ObjectTypeIcon from '@jetlinks-web-core/components/IconValue/ObjectTypeIcon.vue'
import { detailMetaIcons } from '@jetlinks-web-core/components/DetailMetaItem'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText/index.vue'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import { getIotDeviceTypeIcon } from '../../../../hooks/useIotDeviceMeta'
import ProductDirectoryCard from './ProductDirectoryCard.vue'
import type { ProductListAction, ProductListQuery } from '../services/productListRequest'
import { useProductDirectory, type ProductDirectoryItem } from '../hooks/useProductDirectory'
import {
  productAccessName,
  productBrandModel,
  productClassification,
  productDirectoryColumns,
  productDirectoryTableWidth,
  productDisplayName,
  productManufacturer,
  productModel,
  productProtocolName,
} from './productDirectoryPresentation'
const photoPhases = reactive<Record<string, FileReadImageState>>({})
function photoKey(record: ProductDirectoryItem) { return `${record.id}:${record.photoUrl || ''}` }
function photoSrc(record: ProductDirectoryItem) {
  const phase = photoPhases[photoKey(record)] || 'primary'
  if (phase === 'failed') return ''
  return phase === 'fallback' ? getFileReadFallbackUrl(record.photoUrl) : getFileReadUrl(record.photoUrl)
}
function handlePhotoError(record: ProductDirectoryItem) {
  const key = photoKey(record)
  if ((photoPhases[key] || 'primary') === 'primary' && getFileReadFallbackUrl(record.photoUrl)) { photoPhases[key] = 'fallback'; return false }
  photoPhases[key] = 'failed'
  return true
}


const props = defineProps<{
  params: ProductListQuery
  revision: number
  getActions: (p: ProductDirectoryItem) => ProductListAction[]
  canViewDevices: (accessProvider?: string) => boolean
}>()
const emit = defineEmits<{
  (e: 'view', id: string, tab?: string): void
  (e: 'devices', id: string, accessProvider?: string): void
  (e: 'total', value: number | undefined): void
  (e: 'loading', value: boolean): void
}>()

const { t, locale } = useI18n()
const tableRowHeight = 72
const headerHeight = 48
const cardRowHeight = 232
const tableTheme: ThemeConfig = { components: { Table: { borderRadiusLG: 0, colorBorderSecondary: 'var(--line)' } } }

const [DefineIdentity, Identity] = createReusableTemplate<{ record: ProductDirectoryItem }>()
const [DefineState, State] = createReusableTemplate<{ record: ProductDirectoryItem }>()
const [DefineAccess, Access] = createReusableTemplate<{ record: ProductDirectoryItem }>()
const [DefineBrandModel, BrandModel] = createReusableTemplate<{ record: ProductDirectoryItem; field?: 'manufacturer' | 'model' }>()
const [DefineDevices, Devices] = createReusableTemplate<{ record: ProductDirectoryItem }>()
const [DefineRowActions, RowActions] = createReusableTemplate<{ record: ProductDirectoryItem }>()
const [DefineEmptyState, EmptyState] = createReusableTemplate()

type ScrollOwner = { $el: HTMLElement; scrollTo(top: number): void }
const viewport = ref<HTMLElement>()
const table = ref<ScrollOwner>()
const cards = ref<ScrollOwner>()

// 视口尺寸驱动桌面列表拆列与窄屏卡片回退；滚动位置随 KeepAlive 停用/恢复保留。
const { width, height } = useElementSize(viewport)
const tableBody = computed(() => table.value && viewport.value?.querySelector<HTMLElement>('.ant-table-body'))
const { width: bodyWidth } = useElementSize(tableBody)
const availableWidth = computed(() => bodyWidth.value || width.value)
// KeepAlive 停用时容器宽度归零，保留当前布局，避免销毁滚动容器。
const compact = computed<boolean>(previous => width.value > 0 ? width.value < 640 : previous ?? false)
const bodyHeight = computed(() => Math.max(1, height.value - headerHeight))

const columns = computed(() => productDirectoryColumns(t, availableWidth.value))
const splitDeviceType = computed(() => columns.value.some(column => column.key === 'deviceType'))
const tableWidth = computed(() => productDirectoryTableWidth(columns.value))

const list = useProductDirectory(() => props.params)
watch(() => props.revision, () => list.reload())

const scrollElement = computed(() => compact.value ? cards.value?.$el : tableBody.value ?? undefined)
const retained = useRetainedScroll(scrollElement)
function handleScroll(event: Event) {
  const target = scrollElement.value
  if (!target || event.target !== target || !retained.onScroll() || compact.value) return
  if (target.scrollHeight > target.clientHeight && target.scrollHeight - target.scrollTop - target.clientHeight < tableRowHeight * 2) {
    requestMore()
  }
}

function requestMore() {
  if (!list.error.value) void list.loadMore()
}
watch(list.loading, value => emit('loading', value), { immediate: true })
watch(list.total, value => emit('total', value), { immediate: true })
watch([() => list.loading.value, () => list.items.value.length, bodyHeight, compact], async () => {
  await nextTick()
  const itemHeight = compact.value ? cardRowHeight : tableRowHeight
  const containerHeight = compact.value ? height.value : bodyHeight.value
  if (!list.loading.value && list.items.value.length && list.items.value.length * itemHeight < containerHeight) {
    requestMore()
  }
})

function reload() {
  retained.reset()
  ;(compact.value ? cards.value : table.value)?.scrollTo(0)
  list.reload()
}
defineExpose({ reload })

const number = (value: number) => new Intl.NumberFormat(locale.value).format(value)
const accessHint = (record: ProductDirectoryItem) =>
  [productAccessName(record), productProtocolName(record)].filter(Boolean).join(' · ') || t('Product.directory.noAccess')
function infoRaw(record: ProductDirectoryItem, field?: 'manufacturer' | 'model') {
  if (field === 'manufacturer') return productManufacturer(record)
  if (field === 'model') return productModel(record)
  return productBrandModel(record)
}
function infoText(record: ProductDirectoryItem, field?: 'manufacturer' | 'model') {
  if (record.informationError) return t('Product.directory.informationUnavailable')
  const value = infoRaw(record, field)
  if (value) return value
  return field ? t('UnifiedDeviceList.notConfigured') : t('Product.directory.noBrandModel')
}
function inlineActions(record: ProductDirectoryItem) {
  return props.getActions(record).filter(action => action.key === 'update')
}
function overflowActions(record: ProductDirectoryItem) {
  return props.getActions(record).filter(action => action.key !== 'update')
}
function actionTooltip(action: ProductListAction) {
  // 溢出菜单项自带清晰文本，仅在禁用态提示原因，避免重复浮层遮挡。
  if (!action.disabled) return undefined
  return action.tooltip
    ? { ...action.tooltip, placement: 'bottomRight' as const }
    : undefined
}
</script>

<style scoped>
.product-results {
  flex: 1;
  min-height: 228px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-inline: 24px;
  padding-bottom: 12px;
  background: transparent;
}
@container (max-width: 768px) {
  .product-results {
    padding-inline: 16px;
    padding-bottom: 8px;
  }
}
.product-results__viewport {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.product-results :deep(.ant-table-wrapper) {
  flex: 1;
  min-height: 0;
}
/* 空态占位以表体实际可视宽度为上限，避免滚动条宽度估算造成假溢出。 */
.product-results :deep(.ant-table-empty .ant-table-body) {
  container-type: inline-size;
}
.product-results :deep(.ant-table-placeholder .ant-table-expanded-row-fixed) {
  max-inline-size: 100cqi;
}
.product-results :deep(.ant-table-thead > tr > th),
.product-results :deep(.ant-table-thead > tr > td) {
  background: var(--shell-table-head-bg, transparent);
  color: var(--shell-table-head-ink, var(--shell-ink-muted, var(--jet-theme-text-secondary)));
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 500;
  border-bottom-color: var(--shell-divider, var(--line));
}
.product-results :deep(.ant-table-thead > tr > th::before) {
  display: none;
}
.product-results__identity-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  width: 100%;
}
.product-results__avatar,
.product-results__avatar.ant-avatar {
  flex: none;
  background: var(--jet-theme-primary-soft);
  color: var(--jet-theme-primary);
  border-radius: var(--r-4, 10px);
  overflow: hidden;
}
.product-results__identity {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  flex: 1;
}
.product-results__name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
}
.product-results__name {
  min-width: 0;
  max-width: 100%;
  height: auto;
  padding: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.product-results__name :deep(> span) {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.product-results__name.ant-btn.ant-btn-link {
  color: var(--jet-theme-text, var(--ink-1));
  transition: color var(--duration-fast, 160ms) var(--ease-out, ease);
}
.product-results__name.ant-btn.ant-btn-link:not(:disabled):is(:hover, :focus-visible) {
  color: var(--primary-color, var(--jet-theme-primary));
}
.product-results__name.ant-btn.ant-btn-link:not(:disabled):active {
  color: var(--primary-color-active, var(--jet-theme-primary-active, var(--primary-color)));
}
.product-results__metadata {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  width: 100%;
}
.product-results__identity > small {
  min-width: 0;
}
.product-results small {
  display: inline-block;
  max-width: 100%;
  margin-top: 2px;
  color: var(--jet-theme-text-secondary, var(--ink-3));
  font-size: 12px;
  font-weight: 400;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}
.product-results__identity > small {
  margin-top: 3px;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--shell-ink-muted, var(--jet-theme-text-secondary));
}
.product-results__state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}
.product-results__state-tag {
  flex: none;
}
.product-results__type-sub,
.product-results__device-type,
.product-results__access-main {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  max-width: 100%;
}
.product-results small.product-results__type-sub {
  display: inline-flex;
  margin-top: 4px;
}
.product-results__type-sub > .anticon,
.product-results__device-type > .anticon,
.product-results__access-main > .anticon {
  flex: none;
  color: var(--shell-ink-muted, var(--jet-theme-text-secondary));
}
.product-results__type-sub > span,
.product-results__device-type > span,
.product-results__access-main > span,
.product-results__field {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.product-results__field {
  display: inline-block;
  max-width: 100%;
  vertical-align: bottom;
}
.product-results__device-type {
  color: var(--jet-theme-text, var(--ink-1));
  font-size: 13px;
}
.product-results__access-main {
  color: var(--jet-theme-text, var(--ink-1));
}
.product-results__access-main.is-unconfigured,
.product-results__field.is-unconfigured {
  color: var(--jet-theme-text-secondary, var(--ink-3));
}
.product-results__devices-link {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  height: auto;
  padding: 0;
  font-size: 13px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.product-results__devices-link.ant-btn.ant-btn-link {
  color: var(--jet-theme-text, var(--ink-1));
  transition: color var(--duration-fast, 160ms) var(--ease-out, ease);
}
.product-results__devices-link.ant-btn.ant-btn-link:not(:disabled):is(:hover, :focus-visible) {
  color: var(--primary-color, var(--jet-theme-primary));
}
.product-results__devices-link strong {
  font-weight: 600;
}
.product-results__devices-text {
  font-size: 13px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: var(--jet-theme-text-secondary, var(--ink-2));
}
.product-results__devices-text.is-zero {
  color: var(--shell-btn-disabled-ink, #c9cdd4);
}
.product-results__scroll {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
/* VirtualScroll 在后接底栏时会默认绘制底线。 */
.product-results .product-results__scroll:not(:last-child) {
  border-bottom: 0;
}
.product-results__card-row {
  height: var(--product-card-row-height);
  padding-bottom: var(--space-4);
  box-sizing: border-box;
}
.product-results__empty {
  box-sizing: border-box;
  width: 100%;
  padding: 32px 16px;
  min-height: 200px;
  display: grid;
  place-items: center;
}
.product-results__empty > .ant-skeleton {
  width: 100%;
}
.product-results__footer {
  flex: none;
  width: 100%;
  min-height: 36px;
  padding-top: 8px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--jet-theme-text-secondary, var(--ink-3));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.product-results__load-action {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.product-results__load-action > .ant-btn {
  flex: none;
  padding-inline: 0;
  font-size: 12px;
}
.product-results__append-error {
  color: var(--jet-theme-color-error, var(--err));
}
</style>
