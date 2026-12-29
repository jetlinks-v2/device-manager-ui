<template>
  <a-select
    :value="modelValue"
    show-search
    allow-clear
    :filter-option="filterOption"
    :options="options"
    :placeholder="placeholder"
    :disabled="disabled"
    :loading="loading"
    :dropdown-match-select-width="dropdownMatchSelectWidth"
    @dropdownVisibleChange="handleVisibleChange"
    @search="handleSearch"
    @change="handleChange"
    @clear="handleClear"
  >
    <template v-if="rich" #option="option">
      <IotAlarmTargetOption :option="productOption(option)" :type="optionType" />
    </template>
    <template #dropdownRender="{ menuNode: menu }">
      <div v-if="loadError" class="iot-target-select__error">
        <span>{{ $t('DeviceAlarm.workspace.listError') }}</span>
        <a-button type="link" size="small" @mousedown.prevent @click.stop="load">
          {{ $t('DeviceAlarm.workspace.retry') }}
        </a-button>
      </div>
      <component :is="menu" />
    </template>
  </a-select>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import IotAlarmTargetOption from './IotAlarmTargetOption.vue'

export type IotAlarmTargetSelectOption = {
  label: string
  value: string
  disabled?: boolean
  data?: unknown
}

export type IotAlarmTargetSelectQuery = {
  keyword: string
  pageIndex: number
  pageSize: number
}

const props = defineProps({
  modelValue: { type: String, default: undefined },
  request: { type: Function as PropType<(query: IotAlarmTargetSelectQuery) => Promise<{ data: IotAlarmTargetSelectOption[] }>>, required: true },
  staticOptions: { type: Array as PropType<IotAlarmTargetSelectOption[]>, default: () => [] },
  selectedOption: { type: Object as PropType<IotAlarmTargetSelectOption | undefined>, default: undefined },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  reloadKey: { type: [String, Number], default: '' },
  loadOnReload: { type: Boolean, default: false },
  rich: { type: Boolean, default: false },
  optionType: { type: String as PropType<'auto' | 'product' | 'device'>, default: 'auto' },
})

const emit = defineEmits<{
  (event: 'update:modelValue', value: string | undefined): void
  (event: 'change', value: string | undefined, option?: IotAlarmTargetSelectOption): void
}>()

const { t: $t } = useI18n()
const loading = ref(false)
const loaded = ref(false)
const loadError = ref(false)
const keyword = ref('')
const remoteOptions = ref<IotAlarmTargetSelectOption[]>([])
let searchTimer: ReturnType<typeof setTimeout> | undefined
let requestSequence = 0
let disposed = false

const dropdownMatchSelectWidth = computed(() => props.rich ? 336 : true)

const options = computed(() => {
  const staticOptions = [...props.staticOptions]
  const selectedOption = props.selectedOption
  const selectedOptions = selectedOption && !staticOptions.some((item) => item.value === selectedOption.value)
    ? [selectedOption]
    : []
  return [
    ...staticOptions,
    ...selectedOptions,
    ...remoteOptions.value.filter((option) => ![...staticOptions, ...selectedOptions].some((item) => item.value === option.value)),
  ]
})

const productOption = (option: any): IotAlarmTargetSelectOption =>
  option?.data?.label ? option.data : option

const filterOption = (input: string, option: any) => {
  const query = input.trim().toLocaleLowerCase()
  if (!query) return true
  const current = productOption(option)
  const product = current?.data as Record<string, any> || {}
  return [current?.label, current?.value, product.id]
    .filter(Boolean)
    .some(value => String(value).toLocaleLowerCase().includes(query))
}

async function load() {
  const sequence = ++requestSequence
  loading.value = true
  loadError.value = false
  try {
    const page = await props.request({ keyword: keyword.value, pageIndex: 0, pageSize: 100 })
    if (disposed || sequence !== requestSequence) return
    remoteOptions.value = Array.isArray(page?.data) ? page.data : []
    loaded.value = true
  } catch {
    if (!disposed && sequence === requestSequence) {
      loadError.value = true
    }
  } finally {
    if (!disposed && sequence === requestSequence) {
      loading.value = false
    }
  }
}

function handleVisibleChange(open: boolean) {
  if (open && !loaded.value) void load()
}

function handleSearch(value: string) {
  keyword.value = value.trim()
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void load(), 250)
}

function handleChange(value: unknown) {
  if (searchTimer) clearTimeout(searchTimer)
  const nextValue = typeof value === 'string' ? value : undefined
  emit('update:modelValue', nextValue)
  emit('change', nextValue, nextValue ? options.value.find((item) => item.value === nextValue) : undefined)
}

function handleClear() {
  requestSequence += 1
  if (searchTimer) clearTimeout(searchTimer)
  keyword.value = ''
  loaded.value = false
  loadError.value = false
  loading.value = false
  remoteOptions.value = []
}

watch(
  () => props.reloadKey,
  () => {
    requestSequence += 1
    if (searchTimer) clearTimeout(searchTimer)
    keyword.value = ''
    loaded.value = false
    loadError.value = false
    loading.value = false
    remoteOptions.value = []
    if (props.loadOnReload) void load()
  },
)

onBeforeUnmount(() => {
  disposed = true
  requestSequence += 1
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<style scoped lang="less">
.iot-target-select__error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
</style>
