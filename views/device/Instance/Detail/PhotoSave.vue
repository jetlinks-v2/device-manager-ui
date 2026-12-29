<template>
  <a-modal
    :maskClosable="false"
    width="680px"
    :open="true"
    :title="$t('Detail.index.957187-41')"
    @ok="handleOk"
    @cancel="handleCancel"
    :confirmLoading="loading"
  >
    <div class="photo-save">
      <div
        class="photo-save__cropper-wrap"
        @wheel.prevent
      >
        <vue-cropper
          ref="cropperRef"
          :img="previewSrc"
          :fixed="false"
          :fixed-box="false"
          :auto-crop="true"
          :auto-crop-width="240"
          :auto-crop-height="240"
          :can-scale="true"
          :can-move-box="true"
          :can-move="true"
          outputType="jpg"
        />
      </div>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { VueCropper } from 'vue-cropper'

import { useDevicePhotoEditor, DevicePhotoEditorProps, type DevicePhotoEditorEvents } from './useDevicePhotoEditor'
const props = defineProps(DevicePhotoEditorProps)
const emit = defineEmits<DevicePhotoEditorEvents>()
const { $t, loading, previewSrc, handleCancel, cropperRef, handleOk } = useDevicePhotoEditor(props, emit)
</script>

<style lang="less" scoped src="./DevicePhotoEditor.less"></style>
