<template>
  <a-modal
    :open="true"
    :title="isEdit ? $t('DeviceDocument.Save.000001-0') : $t('DeviceDocument.Save.000001-1')"
    :confirmLoading="saving"
    :ok-button-props="{ disabled: uploading || uploadError }"
    :maskClosable="false"
    @ok="handleOk"
    @cancel="emit('close')"
  >
    <a-form ref="formRef" :model="form" layout="vertical">
      <a-form-item
        name="documentType"
        :label="$t('DeviceDocument.Save.000001-2')"
        :rules="[{ required: true, message: $t('DeviceDocument.Save.000001-3') }]"
      >
        <a-select
          v-model:value="form.documentType"
          :options="documentTypes"
          :virtual="false"
          :disabled="isEdit"
          :placeholder="$t('DeviceDocument.Save.000001-3')"
        />
      </a-form-item>
      <a-form-item
        name="name"
        :label="$t('DeviceDocument.Save.000001-4')"
        :rules="[{ required: true, whitespace: true, message: $t('DeviceDocument.Save.000001-5') }]"
      >
        <a-input
          v-model:value="form.name"
          :placeholder="$t('DeviceDocument.Save.000001-5')"
          :maxlength="128"
        />
      </a-form-item>
      <a-form-item
        name="fileId"
        :label="$t('DeviceDocument.Save.000001-6')"
        :rules="[{ required: true, message: $t('DeviceDocument.Save.000001-7') }]"
      >
        <a-upload
          name="file"
          :action="FileStaticPath()"
          :headers="getUploadHeaders()"
          :maxCount="1"
          :fileList="fileList"
          :showUploadList="true"
          @change="handleChange"
          @remove="handleRemove"
        >
          <a-button>
            <template #icon>
              <AIcon type="UploadOutlined" />
            </template>
            {{ form.fileId ? $t('DeviceDocument.Save.000001-8') : $t('DeviceDocument.Save.000001-9') }}
          </a-button>
        </a-upload>
        <a-alert v-if="uploadError" show-icon type="error" :message="$t('DeviceDocument.Save.000001-12')" />
      </a-form-item>
      <a-form-item
        name="sortIndex"
        :label="$t('DeviceDocument.Save.000001-10')"
      >
        <a-input-number
          v-model:value="form.sortIndex"
          style="width: 100%"
          :min="0"
          :precision="0"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { FileStaticPath } from '@jetlinks-web-core/services/file-address'
import { getUploadHeaders } from '@jetlinks-web-core/utils'
import type { DeviceDocument, DocumentDraft } from '@device-manager-ui/api/deviceDocuments'
import { useDocumentUpload } from './useDocumentUpload'

const props = defineProps<{ data?: DeviceDocument; documentTypes: Array<{ label: string; value: string }>; saving?: boolean }>()
const emit = defineEmits<{ close: []; save: [draft: DocumentDraft] }>()
const formRef = ref<FormInstance>()
const isEdit = Boolean(props.data?.id)
const { form, fileList, uploading, uploadError, handleChange, handleRemove, draft } = useDocumentUpload(props.data)

async function handleOk() {
  if (uploading.value || uploadError.value || props.saving) return
  try { await formRef.value?.validate(); emit('save', draft()) } catch { /* 表单显示字段校验信息 */ }
}
</script>
