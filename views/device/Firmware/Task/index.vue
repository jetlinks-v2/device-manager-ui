<template>
    <DefineEmptyCreate>
        <j-permission-button
            v-if="!props?.showPosition"
            type="primary"
            has-permission="device/Firmware:add"
            @click="handleAdd"
        >
            {{ $t('Task.index.219743-1') }}
        </j-permission-button>
    </DefineEmptyCreate>
    <a-drawer
        open
        :title="$t('Task.index.219743-0')"
        placement="right"
        width="min(700px, calc(100vw - 24px))"
        :closable="true"
        @close="$emit('closeDrawer')"
    >
        <template #extra>
            <EmptyCreateButton v-if="!props?.showPosition" />
        </template>

        <div class="search-box">
            <a-space wrap>
                <a-select
                    v-model:value="searchItem.state"
                    class="search-box__state"
                    :options="stateOptions"
                    @change="handleSearch"
                />
                <a-input-search
                    v-model:value="searchItem.name"
                    allow-clear
                    :placeholder="$t('Save.index.646914-6')"
                    @search="handleSearch"
                />
            </a-space>
        </div>

        <a-alert
            v-if="failed"
            class="task-alert"
            type="error"
            show-icon
            :message="$t('Firmware.task.loadFailed')"
        >
            <template #action>
                <a-button size="small" @click="queryTaskList">
                    {{ $t('Product.directory.retry') }}
                </a-button>
            </template>
        </a-alert>

        <a-spin :spinning="loading">
            <div
                v-for="item in taskList"
                :key="item.id"
                class="log-card-item-warp"
                role="button"
                tabindex="0"
                @click="taskDetail(item)"
                @keydown.enter.self.prevent="taskDetail(item)"
                @keydown.space.self.prevent="taskDetail(item)"
            >
                <div class="content">
                    <div class="item-body">
                        <div class="body-header">
                            <a-space class="body-header__main">
                                <div class="header-title">
                                    <j-ellipsis>
                                        {{ item.name || '--' }}
                                    </j-ellipsis>
                                </div>
                                <StatusTag
                                    v-if="item.state?.text || item.state?.value"
                                    :status="resolveFirmwareStatusTone(item.state?.value)"
                                    :text="item.state?.text || item.state?.value"
                                    :bordered="false"
                                />
                            </a-space>
                            <a-space class="body-header__meta">
                                <span class="task-tabular">
                                    {{ formatTime(item.createTime) }}
                                </span>
                                <span v-if="['firmware', 'product'].includes(type)" @click.stop>
                                    <a-dropdown>
                                        <a-tooltip :title="$t('Firmware.list.moreActions')">
                                            <a-button
                                                type="text"
                                                :aria-label="$t('Firmware.list.moreActions')"
                                            >
                                                <template #icon><AIcon type="EllipsisOutlined" /></template>
                                            </a-button>
                                        </a-tooltip>
                                        <template #overlay>
                                            <a-menu>
                                                <a-menu-item>
                                                    <j-permission-button
                                                        type="link"
                                                        :disabled="Boolean(item.waiting || item.processing)"
                                                        danger
                                                        block
                                                        :popConfirm="{
                                                            title: $t('Instance.index.133466-3'),
                                                            onConfirm: () => handleDeleteTask(item.id),
                                                        }"
                                                        has-permission="device/Firmware:update"
                                                    >
                                                        {{ $t('Save.index.646914-24') }}
                                                    </j-permission-button>
                                                </a-menu-item>
                                            </a-menu>
                                        </template>
                                    </a-dropdown>
                                </span>
                            </a-space>
                        </div>

                        <div class="body-detail">
                            <div class="detail-desc">
                                <div class="detail-value">
                                    <j-ellipsis>
                                        {{ item.description || '--' }}
                                    </j-ellipsis>
                                </div>
                            </div>
                        </div>

                        <div class="body-count">
                            <div>
                                <a-space>
                                    <AIcon type="icon-chanpin1" class="body-count__icon" />
                                    <label class="body-count__label">{{ $t('Save.index.646914-7') }}</label>
                                    <span class="body-count__value">{{ item.mode?.text || '--' }}</span>
                                </a-space>
                            </div>
                        </div>

                        <div class="body-progress">
                            <div class="progress--warp">
                                <div
                                    v-for="metric in options(item)"
                                    :key="metric.type"
                                    :class="`progress-item-${metric.bgc}`"
                                    :style="{ width: metric.per + '%' }"
                                ></div>
                            </div>
                        </div>

                        <div class="body-status">
                            <div
                                v-for="metric in options(item)"
                                :key="metric.type"
                                class="status-item"
                            >
                                <AIcon :class="`status-item-${metric.color}`" :type="metric.icon" />
                                <label>{{ metric.label }}</label>
                                <span class="task-tabular">{{ metric.value }}</span>
                            </div>
                            <div class="status-item last-item">
                                <label>{{ $t('Firmware.task.totalCount') }}</label>
                                <span class="status-item__total task-tabular">{{ item.total ?? 0 }}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <CloudEmpty
                v-if="!loading && !failed && taskList.length === 0"
                :search="params?.terms"
                :search-name="$t('Save.index.646914-2')"
            >
                <EmptyCreateButton />
            </CloudEmpty>
        </a-spin>
    </a-drawer>

    <Save
        v-if="visible"
        :data="current"
        :productId="productId"
        :firmwareId="firmwareId"
        @change="saveChange"
    />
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
import { StatusTag } from '@jetlinks-web-core/components'
import Save from './Save/index.vue'
import TaskDetail from './Detail/index.vue'
import { useFirmwareTasks, FirmwareTasksProps } from './useFirmwareTasks'

defineOptions({ name: 'TaskDrawer' })

const props = defineProps(FirmwareTasksProps)
const emit = defineEmits(['closeDrawer'])

const {
    loading,
    failed,
    $t,
    searchItem,
    stateOptions,
    taskState,
    options,
    taskList,
    params,
    visible,
    detailVisible,
    current,
    currentTask,
    queryTaskList,
    handleSearch,
    handleAdd,
    saveChange,
    taskDetail,
    handleDeleteTask,
    closeDetail,
    formatTime,
    resolveFirmwareStatusTone,
    DefineEmptyCreate,
    EmptyCreateButton,
} = useFirmwareTasks(props, emit)
</script>

<style lang="less" scoped src="./FirmwareTasks.less"></style>
