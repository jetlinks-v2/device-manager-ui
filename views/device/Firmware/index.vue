<template>
    <DefineEmptyCreate>
        <CreateActions @add="openCreate" />
    </DefineEmptyCreate>

    <FullPage flex transparent-background>
        <div class="firmware-list__toolbar">
            <ResponsiveToolbar>
                <template #search>
                    <ConditionFilter
                        :columns="columns"
                        @search="handleSearch"
                    />
                </template>
                <template #actions>
                    <EmptyCreateButton />
                    <a-tooltip :title="$t('Firmware.list.refresh')">
                        <a-button
                            type="text"
                            class="firmware-list__refresh"
                            :aria-label="$t('Firmware.list.refresh')"
                            @click="handleRefresh"
                        >
                            <template #icon><AIcon type="ReloadOutlined" /></template>
                        </a-button>
                    </a-tooltip>
                </template>
            </ResponsiveToolbar>
        </div>

        <a-alert
            v-if="loadError"
            class="firmware-list__alert"
            type="error"
            show-icon
            :message="$t('Firmware.list.loadFailed')"
        >
            <template #action>
                <a-button size="small" @click="handleRefresh">
                    {{ $t('Product.directory.retry') }}
                </a-button>
            </template>
        </a-alert>

        <div class="firmware-list__results">
            <j-pro-table
                ref="tableRef"
                mode="TABLE"
                row-key="id"
                :columns="columns"
                :request="loadPage"
                :defaultParams="defaultParams"
                :params="params"
                :scroll="{ x: 1080 }"
                :alert-show="false"
                :body-style="{ padding: 0, background: 'transparent' }"
                @request-error="handleRequestError"
            >
                <template #emptyText>
                    <div>
                        <CloudEmpty
                            v-if="loadedSuccessfully && !loadError"
                            :search="submittedTerms"
                            :search-name="$t('EmptyCreate.names.firmware')"
                        >
                            <EmptyCreateButton />
                        </CloudEmpty>
                    </div>
                </template>
                <template #name="slotProps">
                    {{ getI18nText(slotProps, 'name') }}
                </template>
                <template #description="slotProps">
                    {{ getI18nText(slotProps, 'description') || '--' }}
                </template>
                <template #productId="slotProps">
                    <span>{{ slotProps.productName || '--' }}</span>
                </template>
                <template #signMethod="slotProps">
                    <span class="firmware-list__mono">{{ slotProps.signMethod ? String(slotProps.signMethod).toUpperCase() : '--' }}</span>
                </template>
                <template #createTime="slotProps">
                    <span class="firmware-list__tabular">{{ formatTime(slotProps.createTime) }}</span>
                </template>
                <template #action="slotProps">
                    <TableActions>
                        <TableActionsItem common>
                            <j-permission-button
                                type="link"
                                has-permission="device/Firmware:view"
                                :tooltip="{ title: $t('Firmware.index.858355-8') }"
                                :aria-label="$t('Firmware.index.858355-8')"
                                @click="handleOpenTasks(slotProps)"
                            >
                                <template #icon><AIcon type="FileTextOutlined" /></template>
                            </j-permission-button>
                        </TableActionsItem>
                        <TableActionsItem>
                            <j-permission-button
                                type="text"
                                has-permission="device/Firmware:update"
                                @click="handleEdit(slotProps)"
                            >
                                <template #icon><AIcon type="EditOutlined" /></template>
                                {{ $t('Firmware.index.858355-9') }}
                            </j-permission-button>
                        </TableActionsItem>
                        <TableActionsItem separated>
                            <j-permission-button
                                type="text"
                                danger
                                :loading="deletingId === slotProps.id"
                                :disabled="Boolean(deletingId && deletingId !== slotProps.id)"
                                has-permission="device/Firmware:delete"
                                :popConfirm="{
                                    title: $t('Firmware.index.858355-11'),
                                    onConfirm: () => handleDelete(slotProps.id),
                                }"
                            >
                                <template #icon><AIcon type="DeleteOutlined" /></template>
                                {{ $t('Firmware.index.858355-10') }}
                            </j-permission-button>
                        </TableActionsItem>
                    </TableActions>
                </template>
            </j-pro-table>
        </div>

        <Save
            v-if="visible"
            :data="current"
            :productOptions="productOptions"
            @change="saveChange"
        />
        <Application
            v-if="applicationVisible"
            :product-options="productOptions"
            @change="applicationChange"
            @fallback="handleManualAdd"
        />
        <TaskDrawer
            v-if="showTask"
            :firmwareId="firmwareId"
            :productId="productId"
            type="firmware"
            @close-drawer="showTask = false"
        />
    </FullPage>
</template>

<script lang="ts" setup>
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar';
import { TableActions, TableActionsItem } from '@jetlinks-web-core/components';
import TaskDrawer from './Task/index.vue';
import Save from './Save/index.vue';
import Application from './Application/index.vue';
import CreateActions from './CreateActions.vue';
import { getI18nText } from '../../../utils/i18n';
import { useFirmwareList } from './useFirmwareList';

defineOptions({ name: 'FirmwarePage' });

const {
    $t,
    DefineEmptyCreate,
    EmptyCreateButton,
    tableRef,
    params,
    defaultParams,
    submittedTerms,
    productOptions,
    visible,
    applicationVisible,
    current,
    showTask,
    firmwareId,
    productId,
    columns,
    loadedSuccessfully,
    loadError,
    deletingId,
    loadPage,
    handleRequestError,
    handleRefresh,
    handleSearch,
    openCreate,
    handleOpenTasks,
    handleManualAdd,
    handleEdit,
    saveChange,
    applicationChange,
    handleDelete,
    formatTime,
} = useFirmwareList();
</script>

<style scoped lang="less">
.firmware-list__toolbar {
    flex: none;
    padding: var(--space-4) var(--space-6) var(--space-3);
}

.firmware-list__alert {
    flex: none;
    margin: 0 var(--space-6) var(--space-3);
}

.firmware-list__results {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: 0 var(--space-6) var(--space-3);
}

.firmware-list__refresh {
    display: inline-flex;
    align-items: center;
    justify-content: center;
}

.firmware-list__tabular {
    font-variant-numeric: tabular-nums;
}

.firmware-list__mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
}

@media (max-width: 1120px) {
    .firmware-list__toolbar {
        padding: var(--space-4) var(--space-4) var(--space-3);
    }

    .firmware-list__alert {
        margin: 0 var(--space-4) var(--space-3);
    }

    .firmware-list__results {
        padding: 0 var(--space-4) var(--space-3);
    }
}
</style>
