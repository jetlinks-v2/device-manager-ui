<template>

    <DefineEmptyCreate>
      <j-permission-button
          v-if="!props?.showPosition"
          type="primary"
          hasPermission="device/Firmware:add"
          @click="handleAdd"
      >
          {{ $t('Task.index.219743-1') }}
      </j-permission-button>
    </DefineEmptyCreate>
    <a-drawer
        open
        :title="$t('Task.index.219743-0')"
        placement="right"
        :width="700"
        :closable="false"
        @close="$emit('closeDrawer')"
    >
        <template #extra>
            <EmptyCreateButton v-if="!props?.showPosition" />
        </template>
        <div class="search-box">
            <a-space>
                <a-select
                    v-model:value="searchItem.state"
                    :options="stateOptions"
                    style="width: 100px;text-align: left;"
                />
                <a-input-search v-model:value="searchItem.name" allow-clear :placeholder="$t('Save.index.646914-6')" @search="handleSearch"></a-input-search>
            </a-space>
        </div>
        <div v-for="item in taskList" class="log-card-item-warp" :key="item.id" @click="taskDetail(item)">
          <div class="content">
            <div class="item-body">
              <div class="body-header">
                <a-space>
                  <div class="header-title">
                    <j-ellipsis>
                      {{ item.name || '--' }}
                    </j-ellipsis>
                  </div>
                  <div class="header-status bg-color-200">
                    <j-badge-status
                      :text="item.state?.text"
                      :status="item.state?.value"
                      :statusNames="{
                        ...colorMap,
                      }"
                    ></j-badge-status>
                  </div>
                </a-space>
                <a-space>
                  <div>
                    {{ dayjs(item.createTime).format('YYYY-MM-DD HH:mm:ss') }}
                  </div>
                  <a-dropdown v-if="['firmware', 'product'].includes(type)">
                    <a-button type="text">
                      <AIcon type="EllipsisOutlined"></AIcon>
                    </a-button>
                    <template #overlay>
                      <a-menu>
                        <a-menu-item>
                          <j-permission-button
                            type="link"
                            :disabled="item.waiting || item.processing"
                            danger block
                            :popConfirm="{
                              title: $t('Instance.index.133466-3'),
                              onConfirm: () => {
                                handleDeleteTask(item.id)
                              }
                            }"
                            hasPermission="device/Firmware:update"
                          >{{ $t('Save.index.646914-24') }}</j-permission-button>
                        </a-menu-item>
                      </a-menu>
                    </template>
                  </a-dropdown>
                </a-space>
              </div>
              <div class="body-detail">
                <div class="detail-desc">
                  <div class="detail-value text-color-600">
                    <j-ellipsis>
                      {{ item.description || '--' }}
                    </j-ellipsis>
                  </div>
                </div>
              </div>
              <div class="body-count bg-color-200">
                <div>
                  <a-space>
                    <AIcon type="icon-chanpin1" style="font-size: 16px"/>
                    <label class="text-color-500">{{ $t('Save.index.646914-7') }}</label>
                    <span class="text-color-900">{{ item.mode?.text }}</span>
                  </a-space>
                </div>
              </div>
              <div class="body-progress">
                <div class="progress--warp">
                  <div v-for="metric in options(item)" :class="`progress-metric-${metric.bgc}`"  :style="{ width: metric.per + '%'}" :key="metric.type"></div>
                </div>
              </div>
              <div class="body-status">
                <div v-for="metric in options(item)" class="status-metric" :key="metric.type">
                  <AIcon :class="`status-metric-${metric.color}`" :type="metric.icon"></AIcon>
                  <label>
                    {{ metric.label }}
                  </label>
                  <span>
                    {{ metric.value }}
                  </span>
                </div>
                <div class="status-item last-item">
                  <label>
                    {{ $t('Record.Card.931797-4') }}
                  </label>
                  <span class="text-color-900">
                    {{ item.total }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <CloudEmpty v-if="taskList.length === 0" :search="params?.terms" :search-name="$t('Save.index.646914-2')">
          <EmptyCreateButton />
        </CloudEmpty>
    </a-drawer>
    <Save
        v-if="visible"
        :data="current"
        :productId="productId"
        :firmwareId="firmwareId"
        @change="saveChange"
    ></Save>
    <TaskDetail
        v-if="detailVisible"
        :taskState="taskState"
        :types="type"
        @close-detail="closeDetail"
        @refresh="queryTaskList"
        @delete="(id) => handleDeleteTask(id)"
        :deviceId="props.deviceId"
        :data="currentTask"
    />
</template>

<script setup lang="ts">
import Save from './Save/index.vue';
import TaskDetail from './Detail/index.vue';
import { useFirmwareTasks, FirmwareTasksProps, type FirmwareTasksEvents } from './useFirmwareTasks'
const props = defineProps(FirmwareTasksProps)
const emit = defineEmits(['closeDrawer'])
const { loading, failed, dayjs, $t, searchItem, stateOptions, colorMap, taskState, options, taskList, params, visible, detailVisible, current, currentTask, queryTaskList, handleSearch, handleAdd, saveChange, taskDetail, handleDeleteTask, closeDetail, DefineEmptyCreate, EmptyCreateButton } = useFirmwareTasks(props, emit)
defineOptions({ name: 'TaskDrawer' })
</script>
<style lang="less" scoped src="./FirmwareTasks.less"></style>
