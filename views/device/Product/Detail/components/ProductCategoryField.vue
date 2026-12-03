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
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { queryTree } from '../../../../../api/category'
import { getI18nText } from '../../../../../utils/i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import SaveFeedback from '@jetlinks-web-core/components/Editable/SaveFeedback.vue'
import { useSaveFeedback } from '@jetlinks-web-core/components/Editable/useSaveFeedback'
const props = defineProps<{
  value?: string
  text?: string
  disabled: boolean
  save: (value: string, name: string) => Promise<boolean>
}>()
const { t } = useI18n()
type Node = { value: string; title: string; children: Node[] }
const nodes = ref<Node[]>([]),
  loading = ref(false),
  loaded = ref(false),
  saving = ref(false)
const options = computed(() =>
  props.value && !loaded.value
    ? [{ value: props.value, title: props.text || props.value, children: [] }]
    : nodes.value
)
const { feedback, minimumFeedback, markSaved, resetFeedback } = useSaveFeedback({
  enabled: () => true,
  saving: () => saving.value,
  dirty: () => false,
})
async function load() {
  if (loading.value || loaded.value) return
  loading.value = true
  try {
    const response: any = await queryTree({ paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }] })
    if (response.status !== 200) throw new Error(t('Product.directory.loadFailed'))
    const convert = (list: any[]): Node[] =>
      list.map((n) => ({ value: n.id, title: getI18nText(n, 'name'), children: convert(n.children || []) }))
    nodes.value = convert(response.result || [])
    loaded.value = true
  } catch {
    onlyMessage(t('Product.directory.loadFailed'), 'error')
  } finally {
    loading.value = false
  }
}
async function change(value: string | undefined, labels: string[]) {
  if (props.disabled || saving.value) return
  resetFeedback()
  saving.value = true
  const wait = minimumFeedback()
  try {
    if (await props.save(value || '', labels?.[0] || '')) {
      await wait
      markSaved()
    }
  } finally {
    await wait
    saving.value = false
  }
}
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
