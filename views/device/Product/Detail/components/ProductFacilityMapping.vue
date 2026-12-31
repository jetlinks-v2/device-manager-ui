<template>
  <a-alert v-if="failed" type="error" :message="t('Product.facilityMapping.loadFailed')" show-icon>
    <template #action><a-button size="small" @click="load">{{ t('Product.directory.retry') }}</a-button></template>
  </a-alert>
  <a-skeleton v-else-if="loading" active />
  <CloudEmpty v-else-if="!entries.length" :description="t('Product.facilityMapping.empty')" />
  <template v-else>
    <div class="product-facility-types">
      <span>{{ t('Product.facilityMapping.type') }}</span>
      <a-select
        ref="typePicker"
        :value="selectedId"
        :open="pickerOpen"
        :aria-label="t('Product.facilityMapping.type')"
        :placeholder="t('Product.facilityMapping.choose')"
        :options="options"
        :disabled="saving"
        show-search
        option-filter-prop="label"
        option-label-prop="label"
        @dropdown-visible-change="pickerOpen = $event"
        @change="choose"
      >
        <template #option="option">
          <SelectOption :label="option.label" :description="option.description" />
        </template>
      </a-select>
    </div>
    <SourceMappingEditor
      v-if="current"
      :key="current.type.id"
      :request="request"
      :subject="subject"
      :business-type-id="current.type.id"
      :model-revision="current.type.revision"
      :model="current.model"
      :template="true"
      :providers="catalog?.providers"
      @dirty="dirty = $event"
      @busy="saving = $event"
      @saved="saved"
      @cancel="choose()"
      @change-type="openPicker"
      @edit-model="emit('edit-model')"
      @reload="load"
    />
    <a-alert v-else-if="incomplete" type="warning" :message="t('Product.facilityMapping.partial')" show-icon>
      <template #action><a-button size="small" @click="load">{{ t('Product.directory.retry') }}</a-button></template>
    </a-alert>
    <CloudEmpty v-else-if="!catalog?.hasChoices" :description="t('Product.facilityMapping.noModel')">
      <a-button type="primary" @click="emit('edit-model')">{{ t('Product.facilityMapping.editModel') }}</a-button>
    </CloudEmpty>
  </template>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { request } from '@jetlinks-web/core'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import SourceMappingEditor from '@jetlinks-web-core/components/ObjectOverview/SourceMappingEditor.vue'
import { i18nText } from '@jetlinks-web-core/components/I18n/text'
import type { I18nMessages } from '@jetlinks-web-core/components/I18n/types'
import { compareFacilityOptions, loadProductFacilities } from '../../../../../api/productFacilityMapping'
import { useProductStore } from '../../../../../store/product'
import { useProductFacilityLeave } from '../hooks/useProductDetailNavigation'

defineOptions({ name: 'ProductFacilityMapping' })
const emit = defineEmits<{ 'edit-model': [] }>()

const { t, locale } = useI18n()
const product = useProductStore()
const subject = computed(() => ({ type: 'product', id: product.current.id, name: product.current.name }))
const catalog = shallowRef<Awaited<ReturnType<typeof loadProductFacilities>>>()
const entries = computed(() => catalog.value?.entries ?? [])
const incomplete = computed(() => catalog.value?.providers.some(provider => provider.status === 'unavailable'))
const loading = ref(true), failed = ref(false)
const typePicker = ref<{ focus: () => void }>()
const pickerOpen = ref(false)
const selectedId = ref<string>()
const current = computed(() => entries.value.find(entry => entry.type.id === selectedId.value))
const options = computed(() => entries.value.map(({ type, count, selectable }) => ({
  value: type.id,
  label: i18nText(type.name, (type.others?.i18nMessages as I18nMessages | undefined)?.name, locale.value),
  description: [
    count ? t('Product.facilityMapping.count', { count }) : '',
    incomplete.value ? t('Product.facilityMapping.partial') :
      selectable == null ? '' : t('Product.facilityMapping.selectable', { count: selectable }),
  ].filter(Boolean).join(' · '),
})))

const dirty = ref(false), saving = ref(false)
const confirmLeave = useProductFacilityLeave(dirty, saving)

function openPicker() {
  typePicker.value?.focus()
  pickerOpen.value = true
}

async function choose(id?: string) {
  if (selectedId.value === id || !await confirmLeave()) return
  dirty.value = false
  selectedId.value = id
}

function saved(binding: { businessTypeId: string; productMappings?: unknown[] }) {
  dirty.value = false
  if (!catalog.value) return
  const updated = entries.value.map(entry => entry.type.id === binding.businessTypeId
    ? { ...entry, count: binding.productMappings?.length ?? 0 } : entry)
  catalog.value = { ...catalog.value, entries: updated.sort(compareFacilityOptions) }
}

let controller: AbortController | undefined
async function load() {
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  failed.value = false
  dirty.value = false
  pickerOpen.value = false
  try {
    const data = await loadProductFacilities(request, subject.value.id, signal)
    if (signal.aborted) return
    catalog.value = data
    // 重试保留原类型。首次只有唯一的已配置类型可以直接回显。
    const configured = data.entries.filter(entry => entry.count)
    selectedId.value = selectedId.value
      ? data.entries.find(entry => entry.type.id === selectedId.value)?.type.id
      : configured.length === 1 ? configured[0].type.id : undefined
  } catch {
    if (!signal.aborted) failed.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
onMounted(load)
onScopeDispose(() => controller?.abort())
</script>

<style scoped lang="less">
.product-facility-types {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding-block: var(--space-3);
  .ant-select { width: min(280px, 75%); }
}
</style>
