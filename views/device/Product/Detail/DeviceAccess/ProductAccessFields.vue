<template>
  <InlineEditForm ref="editor" class="config" :groups="fields" :messages="messages" :disabled="disabled" :submit="submit" @change="change">
    <template #editor="{ field, value, update, commit, cancel, disabled: locked, inputId, describedBy }">
      <InlineEditSurface open :label="field.label">
        <template #display><span>{{ field.displayValue }}</span></template>
        <div class="product-config-editor">
          <j-value-item :id="inputId" :aria-label="field.label" :aria-describedby="describedBy"
            :itemType="property(field.key)?.type.type" :model-value="value" :disabled="locked"
            :options="property(field.key) ? options(property(field.key)!) : undefined" @update:modelValue="update" />
          <a-space>
            <a-button size="small" :disabled="locked" @click="cancel">{{ messages.cancel }}</a-button>
            <a-button size="small" type="primary" :disabled="locked" @click="commit">{{ messages.save }}</a-button>
          </a-space>
        </div>
      </InlineEditSurface>
    </template>
  </InlineEditForm>
</template>
<script setup lang="ts">
import { InlineEditForm } from '@jetlinks-web-core/components/InlineEditForm'
import { InlineEditSurface } from '@jetlinks-web-core/components/InlineEditSurface'
import type { ConfigMetadata } from '../../typings'
import { useProductAccessFields } from './hooks/useProductAccessFields'
const props = withDefaults(defineProps<{ groups: ConfigMetadata[]; modelValue: Record<string, unknown>; disabled?: boolean; readonly?: boolean }>(), { disabled: false, readonly: false })
const emit = defineEmits<{ (event: 'change', value: Record<string, unknown>): void }>()
const { editor, groups: fields, messages, property, options, change, submit, validate, reset, edit } = useProductAccessFields(props, emit)
defineExpose({ validate, reset, edit })
</script>
<style scoped>
.product-config-editor { display: grid; gap: var(--space-2); min-width: min(240px, calc(100vw - 48px)); }
</style>
