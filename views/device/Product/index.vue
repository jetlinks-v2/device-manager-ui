<template>
  <DefineEmptyCreate
    ><j-permission-button data-product-tour="create" type="primary" has-permission="device/Product:add" @click="add"
      ><template #icon><AIcon type="PlusOutlined" /></template
      >{{ $t('Product.index.660348-0') }}</j-permission-button
    ></DefineEmptyCreate
  >
  <j-page-container v-bind="$attrs" class="product-page">
    <FullPage transparentBackground :padding="0">
      <section ref="workspace" class="product-page__workspace">
        <div class="product-page__toolbar">
          <ResponsiveToolbar :stack-below="0">
            <template #leading
              ><div class="product-page__filters">
                <div class="product-page__states" role="group" :aria-label="$t('Product.tour.states.title')">
                  <a-button
                    v-for="state in stateOptions"
                    :key="state"
                    type="text"
                    size="small"
                    :class="{ selected: state === 'all' ? stateFilter === undefined : stateFilter === state }"
                    :aria-pressed="state === 'all' ? stateFilter === undefined : stateFilter === state"
                    @click="selectState(state)"
                  >
                    <span v-if="state === 'all'">{{ $t('Product.directory.allProducts') }}</span>
                    <StatusTag v-else appearance="text" :status="state === 1 ? 'success' : 'disabled'" :text="$t(state === 1 ? 'Product.directory.enabled' : 'Product.directory.disabled')" />
                    <span v-if="stateCounts[state] !== undefined" class="product-page__state-count" :class="{ 'is-zero': stateCounts[state] === 0 }">{{ number(stateCounts[state]!) }}</span>
                    <SkeletonText v-else-if="stateCountsLoading" :width="20" :height="12" />
                    <a-tooltip v-else :title="$t('Product.directory.countUnavailable')"><AIcon type="ExclamationCircleOutlined" :aria-label="$t('Product.directory.countUnavailable')" /></a-tooltip>
                  </a-button>
                </div>
              </div></template
            >
            <template #search
              ><ConditionFilter
                class="product-page__search"
                :fields="filterFields"
                :common-fields="commonFilterFields"
                :model-value="filterTerms"
                :placeholder="$t('Product.directory.searchPlaceholder')"
                @update:model-value="handleFilterTermsUpdate"
                @change="handleFilterSearch"
            /></template>
            <template #actions>
              <EmptyCreateButton v-if="!isProject" />
              <a-dropdown :trigger="['click']" placement="bottomRight">
                <a-button data-product-tour="more"><AIcon type="EllipsisOutlined" />{{ $t('Product.directory.moreActions') }}</a-button>
                <template #overlay>
                  <a-menu>
                    <a-menu-item v-for="action in batchActions" :key="action.key">
                      <a-flex align="center" gap="small">
                        <j-permission-button type="text" :has-permission="action.permission ?? true" @click="action.onClick">
                          <template #icon><AIcon :type="action.icon" /></template>{{ action.text }}
                        </j-permission-button>
                        <DocumentHelp v-if="action.key === 'syncCache'" code="device/Product" help-key="syncCache" />
                      </a-flex>
                    </a-menu-item>
                  </a-menu>
                </template>
              </a-dropdown>
              <div class="product-page__utilities">
                <a-tooltip :title="$t('Product.directory.refresh')"><a-button type="text" size="small" :aria-label="$t('Product.directory.refresh')" @click="refresh"><AIcon type="ReloadOutlined" /></a-button></a-tooltip>
                <FeatureTour :scope="workspace" :steps="tourSteps" />
              </div>
            </template>
          </ResponsiveToolbar>
        </div>
        <KeepAlive :key="JSON.stringify(productSearchParams)" :max="3">
        <ProductDirectoryResults
          :key="stateFilter ?? 'all'"
          ref="tableRef"
          :params="tableParams"
          :revision="directoryRevision"
          :get-actions="getActions"
          :can-view-devices="canViewDevices"
          @view="handleView"
          @devices="jumpDevice"
        >
          <template #empty
            ><CloudEmpty
              :description="
                hasSearch
                  ? $t('components.CloudEmpty.searchEmpty', { name: $t('Product.index.660348-15') })
                  : undefined
              "
              ><EmptyCreateButton v-if="!isProject && showEmptyCreate" /></CloudEmpty
          ></template>
        </ProductDirectoryResults>
        </KeepAlive>
      </section>
    </FullPage>
    <a-drawer
      v-model:open="categoryDrawerOpen"
      :title="$t('Product.directory.manageCategories')"
      :width="340"
      :content-wrapper-style="{ inset: '12px 12px 12px auto', maxWidth: 'calc(100vw - 24px)', borderRadius: '24px', overflow: 'hidden' }"
      :mask-style="{ background: 'rgba(31, 35, 41, 0.18)' }"
      :body-style="{ padding: '16px 20px 20px', minHeight: 0 }"
      ><ProductCategoryTree
        :tree-data="categoryTree"
        :active-id="selectedCategoryId"
        :loading="categoryLoading"
        :total-product-count="totalProductCount"
        :unclassified-product-count="unclassifiedProductCount"
        :can-add="canAddCategory"
        :can-update="canUpdateCategory"
        :can-delete="canDeleteCategory"
        @select="handleCategorySelect"
        @select-unclassified="handleUnclassifiedCategorySelect"
        @add-root="openAddRootCategory"
        @add-child="openAddChildCategory"
        @edit="openEditCategory"
        @delete="confirmDeleteCategory"
    /></a-drawer>
    <Save ref="saveRef" :isAdd="isAdd" :title="title" @success="refresh" />
    <ModifyModal
      ref="categoryModalRef"
      :title="categoryTitle"
      :isAdd="categoryModalMode"
      :isChild="categoryModalChildMode"
      :can-save="categoryModalMode === 2 ? canUpdateCategory : canAddCategory"
      @refresh="handleCategoryChanged"
    />
    <SyncCache
      v-if="syncCacheVisible"
      :params="tableParams"
      @success="refresh"
      @incomplete="refresh"
      @close="syncCacheVisible = false"
    />
    <ResourcePackage
      v-if="!isProject"
      ref="resourcePackageRef"
      :can-import-basic="canImportBasic"
      :can-import-resource-package="canImportResourcePackage"
      @success="refresh"
    />
    <ProductExportModal
      v-if="!isProject"
      v-model:open="exportVisible"
      :loading="exporting"
      @export="exportProduct"
    />
  </j-page-container>
</template>

<script setup lang="ts">
import Save from './Save/index.vue'
import SyncCache from './components/SyncCache.vue'
import ProductCategoryTree from './components/ProductCategoryTree.vue'
import ModifyModal from '../Category/components/modifyModal/index.vue'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import FeatureTour from '@jetlinks-web-core/components/FeatureTour/index.vue'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText/index.vue'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import ProductDirectoryResults from './components/ProductDirectoryResults.vue'
import ResourcePackage from './ResourcePackage/index.vue'
import { createReusableTemplate } from '@vueuse/core'
import ProductExportModal from './components/ProductExportModal.vue'
import { useProductPage } from './hooks/useProductPage'

const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
const {
  $t, isProject, add, workspace, stateOptions, stateFilter, selectState, stateCounts, stateCountsLoading, number,
  filterFields, commonFilterFields, filterTerms, handleFilterTermsUpdate, handleFilterSearch,
  batchActions, refresh, tourSteps, productSearchParams, tableRef, tableParams, directoryRevision,
  getActions, canViewDevices, handleView, jumpDevice, hasSearch, showEmptyCreate, categoryDrawerOpen,
  categoryTree, selectedCategoryId, categoryLoading, totalProductCount, unclassifiedProductCount,
  canAddCategory, canUpdateCategory, canDeleteCategory, handleCategorySelect, handleUnclassifiedCategorySelect,
  openAddRootCategory, openAddChildCategory, openEditCategory, confirmDeleteCategory, saveRef, isAdd, title,
  categoryModalRef, categoryTitle, categoryModalMode, categoryModalChildMode, handleCategoryChanged,
  syncCacheVisible, resourcePackageRef, canImportBasic, canImportResourcePackage, exportVisible, exporting, exportProduct,
} = useProductPage()
</script>
<style scoped>
.product-page__workspace {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  border: 0;
  border-radius: var(--r-6, 16px);
  background: var(--shell-surface-solid, var(--bg-solid));
}
.product-page__toolbar {
  flex: none;
  padding: 18px 24px 12px;
}
@container (max-width: 768px) {
  .product-page__toolbar { padding: 12px 16px; }
}
.product-page__toolbar :deep(.responsive-toolbar:not(.is-stacked)) {
  flex-wrap: nowrap;
}
.product-page__toolbar :deep(.responsive-toolbar:not(.is-stacked) .responsive-toolbar__search) {
  flex: 1 1 240px;
  max-width: 440px;
}
.product-page__toolbar :deep(.responsive-toolbar.is-stacked .responsive-toolbar__search) {
  max-width: none;
  flex-basis: 100%;
}
.product-page__filters,
.product-page__states {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  min-width: 0;
  max-width: 100%;
}
.product-page__states {
  overflow-x: auto;
  gap: 2px;
  padding: 3px;
  border-radius: var(--r-pill, 999px);
  background: var(--shell-control-bg, #f2f3f5);
}
.product-page__utilities { display: inline-flex; align-items: center; gap: var(--space-2); }
.product-page__states .ant-btn {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: var(--space-1);
  padding: 0 10px;
  height: 28px;
  border: 0;
  border-radius: var(--r-pill, 999px);
  background: transparent;
  color: var(--shell-ink-2, #4e5969);
  font-size: var(--fs-13);
  white-space: nowrap;
}
.product-page__states :deep(.status-tag--text) {
  color: inherit;
  font: inherit;
  gap: var(--space-1);
}
.product-page__states .ant-btn:focus-visible {
  outline: 2px solid var(--shell-input-focus-border, #1677ff);
  outline-offset: 2px;
}
.product-page__states .ant-btn.selected {
  color: var(--shell-ink-1, #1f2329);
  /* 选中滑块在全局文本按钮悬停和按下时保持浮起。 */
  background: var(--shell-surface-solid, #ffffff) !important;
  font-weight: 600;
  box-shadow: var(--shadow-shell-tab-active);
}
.product-page__state-count {
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
  color: var(--shell-ink-muted, #8f959e);
}
.product-page__states .selected .product-page__state-count:not(.is-zero) {
  color: var(--shell-ink-2, #4e5969);
}
.product-page__state-count.is-zero {
  color: var(--shell-btn-disabled-ink, #c9cdd4);
}
.product-page__search {
  width: 100%;
  min-width: 0;
}
</style>
