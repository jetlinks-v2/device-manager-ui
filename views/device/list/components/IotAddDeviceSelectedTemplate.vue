<template>
  <section v-if="template" class="add-device-selected-template">
    <span class="add-device-selected-template__visual">
      <img
        v-if="imageUrl"
        :referrerpolicy="imageSource === 'external' ? 'no-referrer' : undefined"
        :src="getFileReadUrl(imageUrl, imageSource)"
        :alt="$t('IotDeviceList.iconAlt', { name: template.name })"
        @error="imageFailed = true"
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
import { getFileReadUrl, type FileReadSource } from '@jetlinks-web-core/services/file-address'
import { computed, ref, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceTemplateProductInput, IotDeviceProductTemplate } from '@device-manager-ui/api/device'
import { deviceLibraryCategoryIcon } from '../hooks/device-library/useDeviceLibraryCard'

const props = defineProps({
  template: { type: Object as PropType<IotDeviceProductTemplate | DeviceTemplateProductInput | null>, default: null },
  imageSource: { type: String as PropType<FileReadSource>, default: 'platform' },
})

defineEmits<{
  (event: 'change'): void
}>()

const { t: $t } = useI18n()
const imageFailed = ref(false)
const imageUrl = computed(() => imageFailed.value ? '' : String(props.template?.photoUrl || '').trim())
const categoryIcon = computed(() => deviceLibraryCategoryIcon(props.template?.category))
const templateMeta = computed(() => [
  props.template?.manufacturer,
  props.template?.model,
].filter(Boolean).join(' · ') || $t('IotDeviceList.add.librarySource'))
</script>

<style scoped src="./IotAddDeviceDrawer.css"></style>
