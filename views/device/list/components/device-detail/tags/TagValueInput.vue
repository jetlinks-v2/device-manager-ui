<template>
  <MetadataValueItem v-if="['object', 'array'].includes(type)" v-model="value" :item="tag" />
  <SelectAMap v-else-if="type === 'geoPoint'" v-model:point="value" />
  <a-time-picker v-else-if="isTimeOnlyTag(tag)" v-model:value="dateValue" :size="compact ? 'small' : 'middle'" :aria-label="getTagLabel(tag)" format="HH:mm:ss" value-format="HH:mm:ss" class="tag-value-input" />
  <a-date-picker v-else-if="isDateOnlyTag(tag)" v-model:value="dateValue" :size="compact ? 'small' : 'middle'" :aria-label="getTagLabel(tag)" format="YYYY-MM-DD" value-format="YYYY-MM-DD" class="tag-value-input" />
  <j-value-item v-else v-model:modelValue="value" :item-type="type === 'file' ? 'string' : type"
    :action="FileStaticPath()" :headers="getUploadHeaders()" :options="getTagOptions(tag)"
    :extra-props="{ size:compact ? 'small' : 'middle', 'aria-label':getTagLabel(tag) }" value-format="YYYY-MM-DD HH:mm:ss" class="tag-value-input" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import dayjs from 'dayjs'
import { FileStaticPath } from '@jetlinks-web-core/services/file-address'
import { getUploadHeaders } from '@jetlinks-web-core/utils'
import { getTagLabel, getTagOptions, getTagType, isDateOnlyTag, isTimeOnlyTag, type DeviceTag } from './tagEditor'

const props = defineProps<{ tag: DeviceTag; modelValue: unknown; compact?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const type = computed(() => getTagType(props.tag))
const dateValue = computed({ get: () => typeof props.modelValue === 'string' || dayjs.isDayjs(props.modelValue) ? props.modelValue : undefined, set: value => emit('update:modelValue', value) })
const value = computed({ get: () => props.modelValue, set: value => emit('update:modelValue', value) })
</script>

<style scoped>
.tag-value-input { width: 100%; }
</style>
