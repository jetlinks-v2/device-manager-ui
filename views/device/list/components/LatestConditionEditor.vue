<script setup lang="ts">
import { toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { LatestFilterValue } from '@device-manager-ui/api/deviceLatestData'
import { useLatestConditionEditor } from '../hooks/useLatestConditionEditor'

const props = withDefaults(defineProps<{ value?: LatestFilterValue; rootId?: string }>(), { rootId: '' })
const emit = defineEmits<{ (event: 'update:value', value: LatestFilterValue): void; (event: 'submit'): void }>()
const { t } = useI18n()
const { mode, candidates, selected, operator, textValue, numberValue, booleanValue, loading, error, cursor, scopeId, nullary, numeric,
  operators, valid, load, search, choose, confirm, includeCompatible, candidateKey } = useLatestConditionEditor(toRef(props, 'value'), toRef(props, 'rootId'), value => {
    emit('update:value', value); emit('submit')
  })
const confirmKey = (event: KeyboardEvent) => { if (!event.isComposing) confirm() }
</script>

<template>
  <a-flex vertical :gap="12" style="width: 100%" @keydown.enter.stop="confirmKey">
    <a-typography-text v-if="!scopeId" type="secondary">{{ t('LatestValue.chooseProduct') }}</a-typography-text>
    <template v-else>
      <a-select v-model:value="mode" :aria-label="t('LatestValue.sourceKind')" :options="[
        { value: 'property:self', label: t('LatestValue.property') },
        { value: 'metric:self', label: t('LatestValue.metric') },
        { value: 'metric:parent', label: t('LatestValue.parent') },
        { value: 'metric:linked', label: t('LatestValue.linked') },
      ]" />
      <a-select :value="selected ? candidateKey(selected) : undefined" show-search :filter-option="false"
        :loading="loading" :placeholder="t('LatestValue.search')" :aria-label="t('LatestValue.search')"
        :options="candidates.map(item => ({ value: candidateKey(item), disabled: !item.enabled,
          label: `${item.name} · ${item.origin}${item.valueType.unit ? ` · ${item.valueType.unit}` : ''}` }))"
        @search="search" @change="choose" @dropdown-visible-change="open => open && !candidates.length && load()">
        <template #notFoundContent><a-spin v-if="loading" size="small" /><span v-else>{{ error || t('LatestValue.empty') }}</span></template>
      </a-select>
      <a-button v-if="cursor" size="small" type="link" :loading="loading" @click="load(true)">{{ t('LatestValue.more') }}</a-button>
      <a-alert v-if="error" type="warning" :message="error" show-icon />
      <a-checkbox v-if="selected?.source.kind === 'metric' && mode !== 'metric:linked'" v-model:checked="includeCompatible">{{ t('LatestValue.compatible') }}</a-checkbox>
      <a-select v-if="selected" v-model:value="operator" :options="operators" :aria-label="t('LatestValue.comparison')" />
      <template v-if="selected && !nullary">
        <a-input v-if="['in', 'nin'].includes(operator)" v-model:value="textValue" :placeholder="t('LatestValue.setValues')" />
        <a-input-number v-else-if="numeric" v-model:value="numberValue" style="width: 100%" :addon-after="selected.valueType.unit" :aria-label="t('LatestValue.value')" />
        <a-select v-else-if="selected.valueType.type === 'boolean'" v-model:value="booleanValue"
          :options="[{ value: 'true', label: t('LatestValue.true') }, { value: 'false', label: t('LatestValue.false') }]" />
        <a-input v-else v-model:value="textValue" :placeholder="t('LatestValue.value')" />
      </template>
      <a-button type="primary" :disabled="!valid || !!error" @click="confirm">{{ t('LatestValue.apply') }}</a-button>
    </template>
  </a-flex>
</template>
