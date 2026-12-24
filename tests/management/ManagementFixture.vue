<template>
  <main>
    <header class="fixture-controls">
      <a-button data-test="products" @click="view='product'">产品</a-button>
      <a-button data-test="devices" @click="view='device'">设备</a-button>
      <a-button data-test="permissions" @click="fixture.allowed=!fixture.allowed">切换权限</a-button>
      <a-button data-test="narrow" @click="width=width===1100?480:1100">切换宽度</a-button>
      <a-button data-test="locale" @click="locale=locale==='zh'?'en':'zh'">切换语言</a-button>
      <a-button data-test="mount-products" @click="productsMounted=!productsMounted">装载/卸载产品</a-button>
      <span data-test="saved">{{saved}}</span>
    </header>
    <section v-show="view==='product'" class="fixture-products" :style="{width:width+'px'}">
      <aside><ProductCategoryTree :tree-data="categoryTree" :active-id="selectedCategoryId" :total-product-count="53" :unclassified-product-count="0" @select="handleCategorySelect" @select-unclassified="handleUnclassifiedCategorySelect" /></aside>
      <div class="fixture-content">
        <div class="fixture-search"><ConditionFilter :model-value="filterTerms" :fields="filterFields" :common-fields="commonFilterFields" @update:model-value="handleFilterTermsUpdate" @change="handleFilterSearch" /></div>
        <div class="fixture-actions">
          <PermissionButton data-test="create" :has-permission="fixture.allowed" @click="create">新增产品</PermissionButton>
          <a-segmented :value="status" :options="[{label:'全部',value:'all'},{label:'已启用',value:'1'},{label:'已禁用',value:'0'}]" @change="statusChanged" />
          <a-button data-test="sync-product" @click="syncOpen=true">同步缓存</a-button>
          <a-button data-test="refresh-product" @click="revision++">刷新</a-button>
        </div>
        <KeepAlive v-if="productsMounted">
        <ProductDirectoryResults v-if="view==='product'" :params="productSearchParams" :revision="revision" :get-actions="actions" :can-view-devices="() => fixture.allowed" @view="id=>edit(fixture.products.find(p=>p.id===id)!)"><template #empty><CloudEmpty description="没有产品" /></template></ProductDirectoryResults>
        </KeepAlive>
      </div>
    </section>
    <section v-if="view==='device'" class="fixture-devices" :style="{width:width+'px'}">
      <UnifiedDeviceResults :model="model" v-on="deviceListeners" @selection-change="selectedIds=$event" @load-more="state.loadMore" @visible-change="state.updateVisible" @refresh="reloadDevices" @retry-details="state.retryDetails" />
    </section>
    <SyncCache v-if="syncOpen" :params="productSearchParams" @close="syncOpen=false" />
    <ProductSave ref="save" :is-add="mode" :title="mode===1?'新增产品':'编辑产品'" @success="success" />
  </main>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import SyncCache from '../../views/device/Product/components/SyncCache.vue'
import {useManagementFixture} from './useManagementFixture'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import ProductDirectoryResults from '../../views/device/Product/components/ProductDirectoryResults.vue'
import ProductCategoryTree from '../../views/device/Product/components/ProductCategoryTree.vue'
import ProductSave from '../../views/device/Product/Save/index.vue'
import UnifiedDeviceResults from '../../views/device/list/unified/UnifiedDeviceResults.vue'
const syncOpen = ref(false)
const {fixture,view,width,revision,mode,save,productsMounted,categoryTree,filterTerms,filterFields,commonFilterFields,selectedCategoryId,handleCategorySelect,handleUnclassifiedCategorySelect,handleFilterTermsUpdate,handleFilterSearch,productSearchParams,status,model,deviceListeners,actions,create,edit,success,statusChanged,saved,selectedIds,reloadDevices,state,locale}=useManagementFixture()
</script>
<style>
body{margin:0;font:14px system-ui;color:#30343b;background:#f5f6f8}.fixture-controls{display:flex;gap:8px;padding:16px}.fixture-products{display:flex;height:650px;max-width:100%;background:white}.fixture-products>aside{width:200px;flex:none}.fixture-content{display:flex;flex-direction:column;min-width:0;flex:1}.fixture-search{padding:12px 24px}.fixture-actions{display:flex;gap:8px;padding:0 24px 12px}.fixture-devices{height:650px;max-width:100%;background:white}.fixture-devices>.device-results{height:100%}:root{--space-4:16px;--space-3:12px;--space-2:8px;--space-1:4px;--fs-14:14px;--fs-12:12px;--line:#e5e6eb;--jet-theme-border:#e5e6eb;--jet-theme-text:#30343b;--jet-theme-text-secondary:#677080;--jet-theme-text-disabled:#a9aeb8;--jet-theme-primary:#1677ff;--jet-theme-primary-soft:#e6f4ff;--jet-theme-bg-container:white;--jet-theme-bg-layout:#f5f6f8;--jet-theme-radius:6px}
</style>
