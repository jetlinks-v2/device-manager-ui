<template>
    <div class="file">
    <a-alert v-if="error" :message="error" type="error" show-icon />
        <a-form layout="vertical">
            <a-form-item>
                <template #label>
                    <div>
                        {{ $t('Import.file.677857-0') }}
                        <div class="alert"><AIcon style="margin-right: 5px;" type="InfoCircleOutlined" />{{ $t('Import.file.677857-1') }}</div>
                    </div>
                </template>

                <a-upload-dragger
                    v-model:fileList="modelRef.upload"
                    name="file"
                    :action="FileStaticPath()"
                    :headers="getUploadHeaders()"
                    :maxCount="1"
                    :showUploadList="false"
                    @change="uploadChange"
                    :accept="'.xlsx,.csv'"
                    :before-upload="beforeUpload"
                    :disabled="disabled"
                    @drop="handleDrop"
                >
                    <div class="dragger-box">
                        <AIcon class="icon" type="PlusCircleFilled" />
                        <span style="margin: 16px 0 8px 0">{{ $t('Import.file.677857-2') }}</span>
                        <span>{{ $t('Import.file.677857-3') }}</span>
                    </div>
                </a-upload-dragger>
            </a-form-item>
            <div style="margin-bottom: 16px">
                <a-checkbox v-model:checked="modelRef.file.autoDeploy"
                    >{{ $t('Import.file.677857-4') }}</a-checkbox
                >
            </div>
            <div v-if="importLoading" class="result">
                <div v-if="flag">
                    <a-spin size="small" style="margin-right: 10px" />{{ $t('Import.file.677857-5') }}
                </div>
                <div v-else>
                    <AIcon
                        style="
                            color: #08e21e;
                            margin-right: 10px;
                            font-size: 16px;
                        "
                        type="CheckCircleOutlined"
                    />{{ $t('Import.file.677857-6') }}
                </div>
                <div>{{ $t('Import.file.677857-7') }}{{ count }} {{ $t('Import.file.677857-8') }}</div>
                <div>
                    {{ $t('Import.file.677857-9') }}<span style="color: #ff595e">{{ errCount }}</span>
                    {{ $t('Import.file.677857-8') }}<a
                        v-if="errMessage && !flag && errCount > 0"
                        style="margin-left: 20px"
                        @click="downError"
                        >{{ $t('Import.file.677857-10') }}</a
                    >
                </div>
            </div>
            <a-form-item :label="$t('Import.file.677857-11')">
                <div class="file-download">
                    <a-button class="btn" @click="downFile('xlsx')">{{ $t('Import.file.677857-12') }}</a-button>
                    <a-button class="btn" @click="downFile('csv')">{{ $t('Import.file.677857-13') }}</a-button>
                </div>
            </a-form-item>
        </a-form>
    </div>
</template>

<script setup lang="ts">
import { useDeviceFileImport } from './useDeviceFileImport'
defineOptions({ name: 'DeviceImportFile' })
const props = defineProps<{ product?: string; accessProvider?: string }>()
const { $t, modelRef, importLoading, flag, count, errCount, errMessage, error, disabled,
  downFile, beforeUpload, uploadChange, FileStaticPath, getUploadHeaders, handleDrop, downError } = useDeviceFileImport(props)
</script>

<style scoped lang='less'>
.file {
    .file-type-label {
        display: flex;
        gap: 16px;
        align-items: center;

        .file-type-radio {
            display: flex;
            flex-grow: 1;

            :deep(.ant-radio-button-wrapper) {
                width: 50%;
            }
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

    .dragger-box {
      margin: 46px 0;
      display: flex;
      flex-direction: column;
      color: #666666;
      align-items: center;
      .icon {
        font-size: 30px;
        color: @primary-color;
      }
    }

    .result {
        div {
            margin: 5px 0;
            color: #605e5c;
        }
    }

    .alert {
        height: 40px;
        width: 100%;
        padding: 0 20px 0 10px;
        color: rgba(0, 0, 0, 0.55);
        line-height: 40px;
        background-color: #f6f6f6;
    }

    :deep(.ant-form-item) {
        .ant-upload.ant-upload-drag {
            background: #F8F9FC;
            border: 1px dashed rgba(212, 219, 243, 0.7);
        }
    }
}
</style>
