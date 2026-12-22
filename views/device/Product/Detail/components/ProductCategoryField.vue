<template>
  <span class="product-category-field"
    ><a-tree-select
      :value="value || undefined"
      :disabled="disabled || saving"
      :tree-data="options"
      :bordered="false"
      :placeholder="t('Product.index.660348-42')"
      :loading="loading"
      show-search
      allow-clear
      tree-node-filter-prop="title"
      :dropdown-match-select-width="280"
      :dropdown-style="{ maxWidth: 'calc(100vw - 32px)', maxHeight: 'min(420px,60vh)' }"
      :aria-label="t('Product.index.660348-36')"
      @dropdown-visible-change="(open) => open && load()"
      @change="change"
      ><template #suffixIcon
        ><SaveFeedback v-if="feedback" :state="feedback" /><AIcon v-else type="EditOutlined" /></template
      ><template #notFoundContent
        ><a-skeleton v-if="loading" active :title="false" :paragraph="{ rows: 3 }" /><span v-else>{{
          t('Product.directory.noCategories')
        }}</span></template
      ></a-tree-select
    ></span
  >
</template>
<script setup lang="ts">
import SaveFeedback from '@jetlinks-web-core/components/Editable/SaveFeedback.vue'
import { useProductCategoryField } from '../hooks/useProductCategoryField'
const props = defineProps<{
  value?: string
  text?: string
  disabled: boolean
  save: (value: string, name: string) => Promise<boolean>
}>()

const { t, loading, saving, options, feedback, load, change } = useProductCategoryField(props)
</script>
<style scoped>
.product-category-field {
  display: inline-flex;
  min-width: 80px;
  max-width: 180px;
}
.product-category-field .ant-select {
  width: 100%;
}
.product-category-field :deep(.ant-select-selector) {
  padding-inline: 0 24px !important;
  font-size: inherit;
}
.product-category-field :deep(.ant-select-arrow) {
  inset-inline-end: 3px;
  font-size: 12px;
}
.product-category-field:hover {
  background: var(--surface-soft, var(--bg-trans-4));
  border-radius: var(--r-2);
}
</style>
