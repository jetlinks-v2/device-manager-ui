<template>
  <button
    type="button"
    class="node-select"
    :class="{ 'is-placeholder': !hasConfiguredValue }"
    :disabled="disabled"
    @click="show"
  >
    <j-ellipsis class="node-select__text">
      {{ searchText }}
    </j-ellipsis>
    <AIcon type="FilterOutlined" class="node-select__icon" />
  </button>

  <a-modal
    :title="$t('Type.network.nodeFilterTitle')"
    :open="visible"
    :mask-closable="false"
    destroy-on-close
    width="600px"
    @cancel="handleCancel"
    @ok="handleOk"
  >
    <div class="node-modal__header">
      <span>{{ $t('Type.network.nodeFilterSubtitle') }}</span>
    </div>
    <div class="node-list">
      <a-form ref="formRef" :model="formData">
        <a-form-item name="list" :rules="rules">
          <div
            v-for="(item, index) in formData.list"
            :key="item.id"
            class="node-item"
          >
            <div class="action">
              <a-tooltip :title="$t('Detail.index.258513-10')">
                <a-button
                  danger
                  :aria-label="$t('Detail.index.258513-10')"
                  :disabled="formData.list.length === 1"
                  @click="onDelete(index)"
                >
                  <template #icon>
                    <AIcon type="DeleteOutlined" />
                  </template>
                </a-button>
              </a-tooltip>
            </div>
            <div class="node-item__column">
              <a-select
                v-model:value="item.column"
                allow-clear
                show-search
                :options="tagList"
                :filter-option="filterOption"
                :placeholder="$t('components.TagSearch.396210-2')"
                @change="() => handleChangeColumn(index)"
              />
            </div>
            <div class="node-item__value">
              <a-auto-complete
                v-model:value="item.value"
                allow-clear
                :options="valueList(item.column)"
                :placeholder="$t('components.TagSearch.396210-3')"
                :maxlength="200"
              />
            </div>
            <div class="type">
              <a-tooltip v-if="index === formData.list.length - 1" :title="$t('Type.network.addCondition')">
                <a-button
                  :aria-label="$t('Type.network.addCondition')"
                  :disabled="formData.list.length >= 10"
                  @click="onAdd"
                >
                  <template #icon>
                    <AIcon type="PlusOutlined" />
                  </template>
                </a-button>
              </a-tooltip>
              <a-select
                v-else
                v-model:value="item.type"
                :options="logicOptions"
              />
            </div>
          </div>
        </a-form-item>
      </a-form>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { omit } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { explicitNodeId, nodeFilterOptions } from './nodeSelection'

defineOptions({ name: 'NetworkNodeSelect' })

interface NodeDraftItem {
  id: string
  column?: string
  value?: string
  type: 'and' | 'or'
}

const createRowId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const { t: $t } = useI18n()

const props = defineProps({
  tagList: {
    type: Array as () => Array<{ label: string; value: string }>,
    default: () => [],
  },
  tagValueObj: {
    type: Object as () => Record<string, Array<{ value: string; label?: string }>>,
    default: () => ({}),
  },
  occupiedNodeIds: {
    type: Array as () => string[],
    default: () => [],
  },
  value: {
    type: Array as () => Array<Record<string, any>>,
    default: () => [],
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits<{
  (e: 'change', value: Array<Record<string, any>>): void
}>()

const visible = ref(false)
const formRef = ref<{ validate?: () => Promise<any> }>()

const formData = reactive<{ list: NodeDraftItem[] }>({
  list: [
    {
      id: createRowId(),
      column: undefined,
      value: undefined,
      type: 'and',
    },
  ],
})

const configuredSummary = computed(() => {
  const items = Array.isArray(props.value) ? props.value.filter((item) => item?.column && item?.value) : []
  return items.map((item) => `${item.column}-${item.value}`).join(';')
})

const hasConfiguredValue = computed(() => Boolean(configuredSummary.value))
const searchText = computed(() => configuredSummary.value || $t('Detail.NodeSelect.141135-0'))

const logicOptions = computed(() => [
  { label: $t('components.TagSearch.396210-4'), value: 'and' },
  { label: $t('components.TagSearch.396210-5'), value: 'or' },
])

const filterOption = (input: string, option: { label?: string; value?: string }) => {
  const target = String(option?.label ?? option?.value ?? '').toLowerCase()
  return target.includes(input.toLowerCase())
}

const show = () => {
  if (props.disabled) return
  visible.value = true
}

const valueList = (column?: string) =>
  nodeFilterOptions(
    column ? props.tagValueObj?.[column] : undefined,
    column,
    formData.list,
    props.occupiedNodeIds,
    explicitNodeId(props.value),
  )

const rules = computed(() => [
  {
    validator: (_: unknown, value: NodeDraftItem[]) => {
      const errors: string[] = []
      if (Array.isArray(value) && value.length) {
        value.forEach((item) => {
          if (item.column && !item.value) {
            errors.push($t('components.TagSearch.396210-6', [item.column]))
          }
        })
      }
      if (errors.length) {
        return Promise.reject(errors.join('; '))
      }
      return Promise.resolve()
    },
  },
])

const onAdd = () => {
  formData.list.push({
    id: createRowId(),
    column: undefined,
    value: undefined,
    type: 'and',
  })
}

const onDelete = (index: number) => {
  formData.list.splice(index, 1)
  void formRef.value?.validate?.().catch(() => {})
}

const handleChangeColumn = (index: number) => {
  if (formData.list[index]) {
    formData.list[index].value = undefined
  }
}

const syncFormList = (val: unknown) => {
  const items = Array.isArray(val) ? val.filter(Boolean) : []
  formData.list = items.length
    ? items.map((item: any) => ({
        id: createRowId(),
        column: item.column,
        value: item.value,
        type: item.type === 'or' ? 'or' : 'and',
      }))
    : [{ id: createRowId(), column: undefined, value: undefined, type: 'and' }]
}

const handleCancel = () => {
  visible.value = false
  syncFormList(props.value)
}

const handleOk = async () => {
  try {
    await formRef.value?.validate?.()
  } catch {
    return
  }
  const result = formData.list.filter((item) => item.column && item.value)
  if (!result.length) {
    onlyMessage($t('Detail.NodeSelect.141135-1'), 'warning')
    return
  }
  visible.value = false
  emit(
    'change',
    result.map((item) => omit(item, 'id')),
  )
}

watch(() => props.value, syncFormList, { immediate: true })

watch(visible, () => {
  syncFormList(props.value)
})
</script>

<style lang="less" scoped>
.node-modal__header {
  padding-bottom: var(--space-3);
  color: var(--text-color-secondary);
  font-size: var(--fs-13);
}

.node-select {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  min-height: 36px;
  padding: var(--space-1) var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--r-5);
  background-color: var(--bg-control);
  color: var(--text-color);
  font-size: var(--fs-13);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);

  &:hover:not(:disabled) {
    background-color: var(--bg-hover);
  }

  &:focus-visible {
    outline: none;
    border-color: var(--primary-color);
    background-color: var(--bg);
    box-shadow: var(--shell-input-focus-ring);
  }

  &:disabled {
    color: var(--text-color-disabled);
    cursor: not-allowed;
  }

  &.is-placeholder {
    color: var(--text-color-placeholder);
  }
}

.node-select__text {
  min-width: 0;
  flex: 1 1 0;
}

.node-select__icon {
  flex: none;
  color: var(--text-color-muted);
}

.node-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);

  &:not(:last-child) {
    margin-bottom: var(--space-3);
  }

  .node-item__column {
    width: 150px;
    flex: none;
  }

  .node-item__value {
    flex: 1 1 0;
    min-width: 0;
  }

  .type {
    width: 72px;
    flex: none;
  }
}
</style>
