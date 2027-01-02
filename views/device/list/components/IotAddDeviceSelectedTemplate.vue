<template>
  <section v-if="template" class="add-device-selected-template">
    <span class="add-device-selected-template__visual">
      <img
        v-if="image.src.value"
        :referrerpolicy="image.referrerpolicy.value"
        :src="image.src.value"
        :alt="$t('IotDeviceList.iconAlt', { name: template.name })"
        @error="image.handleError"
      >
      <AIcon v-else :type="categoryIcon" aria-hidden="true" />
    </span>
    <div class="add-device-selected-template__body">
      <strong>{{ template.name }}</strong>
      <span>{{ templateMeta }}</span>
    </div>
    <a-button size="small" @click="$emit('change')">
      <template #icon>
        <AIcon type="SwapOutlined" aria-hidden="true" />
      </template>
      {{ $t('IotDeviceList.add.changeDevice') }}
    </a-button>
  </section>
</template>

<script setup lang="ts">
import type { FileReadSource } from '@jetlinks-web-core/services/file-address'
import { useFileReadImage } from '@jetlinks-web-core/hooks/useFileReadImage'
import { computed, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceCreationSource, DeviceTemplateProductInput, IotDeviceProductTemplate } from '@device-manager-ui/api/device'
import { deviceLibraryCategoryIcon } from '../hooks/device-library/useDeviceLibraryCard'

const props = defineProps({
  template: { type: Object as PropType<IotDeviceProductTemplate | DeviceTemplateProductInput | null>, default: null },
  creationSource: { type: String as PropType<DeviceCreationSource>, default: 'product' },
  imageSource: { type: String as PropType<FileReadSource>, default: 'platform' },
})

defineEmits<{
  (event: 'change'): void
}>()

const { t: $t } = useI18n()
const image = useFileReadImage(() => String(props.template?.photoUrl || '').trim(), () => props.imageSource)
const categoryIcon = computed(() => deviceLibraryCategoryIcon(props.template?.category))
const templateMeta = computed(() => [
  $t(props.creationSource === 'library' ? 'IotDeviceList.add.librarySource' : 'IotDeviceList.add.existingProduct'),
  props.template?.manufacturer,
  props.template?.model,
].filter(Boolean).join(' · '))
</script>

<style scoped src="./IotAddDeviceDrawer.css"></style>
