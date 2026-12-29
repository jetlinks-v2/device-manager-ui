<template>

    <DefineEmptyCreateAction1>
      <slot name="instanceAdd"></slot>
    </DefineEmptyCreateAction1>
    <DefineEmptyCreateAction2>
      <j-permission-button
          v-if="!slots.instanceAdd"
          type="primary"
          key="add"
          @click="handleAdd"
          hasPermission="device/Instance:add"
      >
          <template #icon
              ><AIcon type="PlusOutlined"
          /></template>
          {{ $t('Instance.index.133466-0') }}
      </j-permission-button>
    </DefineEmptyCreateAction2>
    <j-page-container>
    <FullPage transparentBackground>
      
        <a-alert v-if="requestError" :message="requestError" type="error" show-icon><template #action><a-button @click="onRefresh">{{ $t('ThingModelEditor.retry') }}</a-button></template></a-alert>
        <pro-search
            :columns="columns"
            target="device-instance"
            @search="handleSearch"
        />
        <JProTable
            ref="instanceRef"
            :columns="columns"
            :request="queryDetails"
            :defaultParams="{
                sorts: [{ name: 'createTime', order: 'desc' }, { name: 'name', order: 'desc'}],
                context: deviceListQueryContext,
            }"
            :rowSelection="
                isCheck
                    ? {
                          selectedRowKeys: _selectedRowKeys,
                          onSelect: onSelectChange,
                          onSelectAll: selectAll,
                          onSelectNone: () => (_selectedRowKeys = []),
                      }
                    : false
            "
            :params="params"
            modeValue="CARD"
        >
          <template #emptyText>
            <CloudEmpty :search="params?.terms" :search-name="$t('UnifiedDeviceList.device')">
              <a-space><EmptyCreateButtonAction1 /><EmptyCreateButtonAction2 /></a-space>
            </CloudEmpty>
          </template>
            <template #headerLeftRender>
                <RegistryComponent code="addTool" is="a-space" @save="saveBtn">
                    <EmptyCreateButtonAction1 />
                    <EmptyCreateButtonAction2 v-if="!slots.instanceAdd" />
                    <BatchDropdown
                        key="batch"
                        v-model:isCheck="isCheck"
                        :actions="batchActions"
                        @change="onCheckChange"
                    />
                </RegistryComponent>
            </template>
            <template #card="slotProps">
                <CardBox
                    :value="slotProps"
                    @click="handleClick"
                    :actions="getActions(slotProps, 'card')"
                    :active="_selectedRowKeys.includes(slotProps.id)"
                    :status="slotProps.state?.value"
                    :statusText="slotProps.state?.text"
                    :statusNames="{
                        online: 'processing',
                        offline: 'error',
                        notActive: 'warning',
                    }"
                >
                    <template #img>
                        <Image
                            class="card-list-img-80"
                            :src="
                                getFileReadUrl(slotProps?.devicePhotoUrl || slotProps?.photoUrl || slotProps?.productPhotoUrl) ||
                                device.deviceCard
                            "
                        />
                    </template>
                    <template #content>
                        <j-ellipsis
                            style="
                                width: calc(100% - 100px);
                                margin-bottom: 18px;
                            "
                        >
                            <span style="font-size: 16px; font-weight: 600">
                                {{ getI18nText(slotProps, 'name') }}
                            </span>
                        </j-ellipsis>
                        <a-row>
                            <a-col :span="12">
                                <div class="card-item-content-text">
                                    {{ $t('Instance.index.133466-1') }}
                                </div>
                                <div>{{ slotProps.deviceType?.text }}</div>
                            </a-col>
                            <a-col :span="12">
                                <div class="card-item-content-text">
                                    {{ $t('Instance.index.133466-2') }}
                                </div>
                                <j-ellipsis style="width: 100%">
                                    {{ getI18nText(slotProps, 'productName') }}
                                </j-ellipsis>
                            </a-col>
                        </a-row>
                    </template>
                    <template #actions="item"><LegacyDeviceAction :action="item" appearance="card" @execute="item.onClick" /></template>
                </CardBox>
            </template>
            <template #state="slotProps">
                <j-badge-status
                    :status="slotProps.state?.value"
                    :text="slotProps.state?.text"
                    :statusNames="{
                        online: 'processing',
                        offline: 'error',
                        notActive: 'warning',
                    }"
                />
            </template>
            <template #name="slotProps">
                {{ getI18nText(slotProps, 'name') }}
            </template>
            <template #description="slotProps">
                {{ getI18nText(slotProps, 'description') }}
            </template>
            <template #productName="slotProps">
                {{ getI18nText(slotProps, 'productName') }}
            </template>
            <template #createTime="slotProps">
                <span>{{
                    slotProps?.createTime
                        ? dayjs(slotProps.createTime).format(
                              'YYYY-MM-DD HH:mm:ss',
                          )
                        : ''
                }}</span>
            </template>
            <template #action="slotProps">
                <a-space :size="16">
                    <template
                        v-for="i in getActions(slotProps, 'table')"
                        :key="i.key"
                    >
                        <LegacyDeviceAction :action="i" appearance="table" @execute="i.onClick" />
                    </template>
                </a-space>
            </template>
        </JProTable>
      
    </FullPage>
    </j-page-container>
    <Import
        v-if="importVisible"
        @cancel="importVisible = false"
        @save="onRefresh"
    />
    <Export
        v-if="exportVisible"
        @close="exportVisible = false"
        :data="params"
        @save="onRefresh"
    />
    <Process
        v-if="operationVisible"
        @close="operationVisible = false"
        :api="api"
        :type="type"
        :data="params"
        @save="onRefresh"
    />
    <Save
        v-if="visible"
        :data="current"
        @close="visible = false"
        @save="saveBtn"
    />
</template>

<script setup lang="ts">
import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import { useSlots } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import dayjs from 'dayjs'
import Import from './Import/modal.vue'
import Export from './Export/index.vue'
import Process from './Process/index.vue'
import Save from './Save/index.vue'
import BatchDropdown from '@jetlinks-web-core/components/BatchDropdown/index.vue'
import LegacyDeviceAction from './components/LegacyDeviceAction.vue'
import { device } from '../../../assets'
import { getI18nText } from '../../../utils/i18n'
import { useLegacyDeviceList } from './hooks/useLegacyDeviceList'
const slots = useSlots()
const { $t, instanceRef, params, _selectedRowKeys, visible, current, columns, requestError,
  queryDetails, deviceListQueryContext, getActions, importVisible, exportVisible, operationVisible,
  api, type, batchActions, activeAllDevice, disabledSelectedDevice, isCheck, onSelectChange,
  selectAll, handleClick, onCheckChange, handleAdd, onRefresh, saveBtn, handleSearch } = useLegacyDeviceList()
const [DefineEmptyCreateAction1, EmptyCreateButtonAction1] = createReusableTemplate()
const [DefineEmptyCreateAction2, EmptyCreateButtonAction2] = createReusableTemplate()
defineExpose({ reload: onRefresh, activeAllDevice, disabledSelectedDevice })
</script>
