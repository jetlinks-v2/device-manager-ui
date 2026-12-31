<template>
  <CardSummary
    class="add-device-library__card"
    :data="cardData"
    :active="selected"
    :disabled="disabled"
    :background-opacity="100"
    @click="emit('select', template.id)"
  >
    <template #title>
      <a-tooltip :title="cardData.title">{{ cardData.title }}</a-tooltip>
    </template>
    <template #subtitle>
      <a-tooltip :title="subtitleTooltip">{{ cardData.subtitle }}</a-tooltip>
    </template>
    <template v-if="cardData.description" #description>
      <a-tooltip :title="cardData.description">{{ cardData.description }}</a-tooltip>
    </template>
    <template v-if="visibleTags.length" #tags>
      <div class="add-device-library__template-tags">
        <a-tooltip v-for="tag in visibleTags" :key="tag" :title="tag">
          <a-tag>{{ tag }}</a-tag>
        </a-tooltip>
        <a-tooltip v-if="hiddenTagCount" :title="tagTooltip">
          <a-tag>+{{ hiddenTagCount }}</a-tag>
        </a-tooltip>
      </div>
    </template>
  </CardSummary>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { IotDeviceProductTemplate } from '@device-manager-ui/api/device'
import { CardSummary } from '@jetlinks-web-core/components'
import type { FileReadSource } from '@jetlinks-web-core/services/file-address'
import { useDeviceLibraryCard } from '../hooks/device-library/useDeviceLibraryCard'

const props = defineProps({
  template: { type: Object as PropType<IotDeviceProductTemplate>, required: true },
  imageSource: { type: String as PropType<FileReadSource>, default: 'platform' },
  selected: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  compactMeta: { type: Boolean, default: false },
  showDescription: { type: Boolean, default: true },
})

const emit = defineEmits<{
  (e: 'select', templateId: string): void
}>()

// 展示与事件转发留在组件，禁用点击和键盘行为由 CardSummary 统一处理。
const { cardData, visibleTags, hiddenTagCount, tagTooltip } = useDeviceLibraryCard(props)
const subtitleTooltip = computed(() => (
  !props.showDescription && props.template.summary
    ? `${cardData.value.subtitle} · ${props.template.summary}`
    : cardData.value.subtitle
))
</script>

<style scoped src="./IotAddDeviceDrawer.css" lang="less">

</style>
