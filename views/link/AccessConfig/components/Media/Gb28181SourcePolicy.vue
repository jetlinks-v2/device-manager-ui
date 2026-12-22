<template>
  <a-form-item
    name="strictSource"
    :label="t('Media.GB28181.sourceMode')"
    :extra="t(modelValue ? 'Media.GB28181.sourceStrictHelp' : 'Media.GB28181.sourceCompatibleHelp')"
  >
    <a-radio-group :value="modelValue" @update:value="emit('update:modelValue', $event)">
      <a-radio :value="false">{{ t('Media.GB28181.sourceCompatible') }}</a-radio>
      <a-radio :value="true">{{ t('Media.GB28181.sourceStrict') }}</a-radio>
    </a-radio-group>
  </a-form-item>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps({ modelValue: { type: Boolean, default: false } })
const emit = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()
const { t } = useI18n()
</script>
