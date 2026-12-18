<template>
    <a-modal
        :title="$t('Tags.Save.446332-0')"
        :width="1000"
        :open="true"
        :confirmLoading="loading"
        @ok="handleOk"
        @cancel="handleCancel"
    >
        <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')" />
        <div style="max-height: 500px; overflow-y: auto">
          <a-table
              rowKey="id"
              :columns="columns"
              :data-source="dataSource"
              bordered
              :pagination="false"
          >
            <template #bodyCell="{ column, text, record }">
              <div style="width: 280px">
                <template v-if="column.dataIndex === 'key' || column.dataIndex === 'name'">
                  <j-ellipsis>{{ text }}</j-ellipsis>
                </template>
                <template v-else>
                  <SelectAMap
                      v-if="record.type === 'geoPoint'"
                      v-model:point="record.value"
                  />
                  <template v-else>
                    <j-value-item
                        v-model:modelValue="record.value"
                        :itemType="record.type === 'array' ? 'object' : (record.type === 'file' ? 'string' : record.type)"
                        :action="FileStaticPath()"
                        style="width: 100%"
                        :headers="getUploadHeaders()"
                        :options="tagValueOptions(record)"
                    />
                  </template>
                </template>
              </div>
            </template>
          </a-table>
        </div>
    </a-modal>
</template>

<script setup lang="ts">

import { useDeviceInstanceTagEditor, type DeviceInstanceTagEditorEvents } from './useDeviceInstanceTagEditor'

const emit = defineEmits(['close', 'save'])
const { failed, tagValueOptions, FileStaticPath, getUploadHeaders, $t, columns, dataSource, loading, handleOk, handleCancel } = useDeviceInstanceTagEditor(emit)

</script>
