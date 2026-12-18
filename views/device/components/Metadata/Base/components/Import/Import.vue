<template>
    <slot name="trigger" :open="showImport" :disabled="disabled">
    <j-permission-button
        type="primary"
        key="import"
        ghost
        :disabled="disabled"
        :hasPermission="permission"
        :tooltip="{
            title: disabled
                ? $t('Base.Base.640395-5')
                : '',
        }"
        @click="showImport"
    >
      <template #icon>
        <AIcon type="DownloadOutlined" />
      </template>
      {{ $t('Import.Import.317604-0') }}
    </j-permission-button>
    </slot>
    <a-modal
        v-if="visible"
        open
        :title="$t('Import.Import.317604-1')"
        :width="600"
        :keyboard="false"
        :maskClosable="false"
        :okButtonProps="{
            disabled: !successCount,
        }"
        :getContainer="modalContainer"
        @cancel="onCancel"
        @ok="onOk"
    >
        <a-form layout="vertical">
            <a-form-item :label="$t('Import.Import.317604-2')">
                <a-upload-dragger
                    name="file"
                    :headers="getUploadHeaders()"
                    :maxCount="1"
                    :accept="'.xlsx,.csv'"
                    :showUploadList="showUploadList"
                    :before-upload="beforeUpload"
                    @change="uploadChange"
                    @reject="onReject"
                    @drop="handleDrop"
                >
                    <a-alert v-if="error" :message="error" type="error" show-icon />
      <div class="dragger-box">
                      <div>
                        <AIcon class="icon" type="PlusCircleFilled" />
                      </div>
                        <span style="margin: 16px 0 8px 0"
                        >{{ $t('Import.Import.317604-3') }}</span
                        >
                        <span>{{ $t('Import.Import.317604-4') }}</span>
                    </div>
                    <template #itemRender="{ file }">
                        <a-space>{{ file.name }}</a-space>
                    </template>
                </a-upload-dragger>
            </a-form-item>
            <a-form-item :label="$t('Import.Import.317604-5')">
                <div class="file-download">
                    <a-button class="btn" @click="downFile('xlsx')"
                    >{{ $t('Import.Import.317604-6') }}</a-button
                    >
                    <a-button class="btn" @click="downFile('csv')"
                    >{{ $t('Import.Import.317604-7') }}</a-button
                    >
                </div>
            </a-form-item>
        </a-form>
    </a-modal>
</template>

<script setup lang="ts">
import { usePropertyImport } from './usePropertyImport'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { PropType } from 'vue'
defineOptions({ name: 'MetadataImport' })
const props = defineProps({
  target: { type: String, default: undefined },
  metadata: { type: Array as PropType<MetadataItem[]>, default: () => [] },
  type: { type: String, default: undefined },
  disabled: { type: Boolean, default: false },
  permission: { type: [String, Array, Boolean], default: undefined },
})
const emit = defineEmits<{ ok: [rows: MetadataItem[]] }>()
const { $t, visible, successCount, errorCount, showUploadList, loading, error, modalContainer,
  showImport, onCancel, onOk, onReject, downFile, beforeUpload, uploadChange, getUploadHeaders, handleDrop,
  handleError } = usePropertyImport(props, emit)
</script>

<style scoped lang="less">
.dragger-box {
  margin: 46px 0;
  display: flex;
  flex-direction: column;
  color: #666666;

  .icon {
    font-size: 30px;
    color: @primary-color;
  }
}

.file-download {
  display: flex;
  gap: 16px;

  .btn {
    border: none;
    background-color: #ECECF0;
    width: 152px;
    color: #666666;
  }
}
</style>
