<template>
  <a-tree-select
    show-search
    label-in-value
    :value="value ? { value, label: name ? name + ' · ' + value : value } : undefined"
    :placeholder="t('Region.edit.search')"
    :tree-data="nodes"
    :field-names="fields"
    :filter-tree-node="false"
    :loading="loading || initializing"
    :load-data="onLoad"
    :dropdown-render="renderMenu"
    @dropdown-visible-change="onVisible"
    @search="search"
    @update:value="onUpdateValue"
    @select="onSelect"
  >
    <template #notFoundContent>
      <a-spin v-if="loading || initializing" size="small" />
      <span v-else-if="failed">{{ failureMessage }}</span>
      <span v-else>{{ t(keyword ? 'Region.edit.noMatch' : 'Region.builtin.empty') }}</span>
    </template>
  </a-tree-select>
  <a-form-item-rest>
    <a-alert v-if="failed || roots?.length === 0" class="catalog-message" :type="failed ? 'warning' : 'info'"
      :message="failed ? failureMessage : t('Region.builtin.empty')">
      <template #action>
        <a-button type="link" size="small" :loading="loading" @click="retry">{{ t('Region.weather.retry') }}</a-button>
        <j-permission-button v-if="!failed" :has-permission="['system/Region:add', 'system/Region:update']"
          :loading="initializing" @click="initializeBuiltin">{{ t('Region.builtin.load') }}</j-permission-button>
      </template>
    </a-alert>
  </a-form-item-rest>
</template>

<script setup lang="ts">
import { computed, h, onScopeDispose } from 'vue'
import { Button, type TreeSelectProps } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { BuiltinRegion } from '@device-manager-ui/api/geo/region'
import type { useArea } from '../hooks'

const props = defineProps<{ value?: string; name?: string; catalog: ReturnType<typeof useArea> }>()
const emit = defineEmits<{
  'update:value': [value: string | undefined]
  select: [row: BuiltinRegion]
}>()
const { t } = useI18n()
const { roots, nodes, loading, failed, unsupported, initializing, keyword, page, more,
  loadBuiltin, search, searchPage, retry, initializeBuiltin, close } = props.catalog
const failureMessage = computed(() => t(unsupported.value ? 'Region.edit.upgrade' : 'Region.builtin.failed'))
const fields = { value: 'code', label: 'title' }

function onVisible(open: boolean) {
  if (open) void loadBuiltin()
  else search('')
}

const onLoad: NonNullable<TreeSelectProps['loadData']> = node => loadBuiltin({ id: node.id })

// TreeSelect 在 select 前触发表单校验，需在 update:value 时同步写回区划代码。
function onUpdateValue(selected: unknown) {
  const next = selected && typeof selected === 'object' ? (selected as { value?: unknown }).value : selected
  emit('update:value', next == null || next === '' ? undefined : String(next))
}

function onSelect(_value: unknown, node: unknown) {
  emit('select', node as BuiltinRegion)
}

// 搜索分页只更新弹层里的候选，翻页时保留输入焦点和已选择的值。
const renderMenu: NonNullable<TreeSelectProps['dropdownRender']> = options => {
  const menuNode = options?.menuNode
  if (!keyword.value || (!more.value && !page.value)) return menuNode
  const action = (step: number, disabled: boolean, key: string) => h(Button, {
    type: 'link', size: 'small', disabled: loading.value || disabled,
    onClick: () => searchPage(page.value + step),
  }, () => t(key))
  return h('div', [menuNode, h('div', { onMousedown: (event: MouseEvent) => event.preventDefault() }, [
    action(-1, !page.value, 'Region.edit.previous'), String(page.value + 1), action(1, !more.value, 'Region.edit.next'),
  ])])
}

onScopeDispose(close)
</script>

<style scoped lang="less">
.catalog-message {
  margin-top: var(--space-2);
}
</style>
