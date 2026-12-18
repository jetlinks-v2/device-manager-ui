<template>
<div class="left">
          <div class="left-header">
            <span>{{ $t('Child.index.135369-4') }}<DocumentHelp code="iot-user-device-list" help-key="gateway.cloudDevices" /></span>
            <a-space>
              <j-permission-button
                  v-if="!isSaaS"
                  :tooltip="{ title: $t('Child.index.135369-5') }"
                  type="link"
                  @click="onClick('add')"
              >
                <AIcon type="PlusOutlined" />
              </j-permission-button>
              <j-permission-button
                  :tooltip="{
                    title: $t('Child.index.135369-6'),
                  }"
                  type="link"
                  @click="onClick('bind')"
              >
                <AIcon type="DisconnectOutlined"/>
              </j-permission-button>
            </a-space>
          </div>
          <div class="mapping-search">
            <ConditionFilter
                :columns="searchColumns"
                @search="onSearch"
            />
          </div>
          <div class="left-list">
            <div class="mapping-table">
              <a-dropdown
                  :trigger="['contextmenu']"
                  :open="menuVisible"
                  @open-change="handleVisible"
              >
                <template #overlay v-if="_customRow.id">
                  <a-menu>
                    <a-menu-item
                        v-for="item in action"
                        :key="item.key"
                        style="width: 150px;"
                    >
                      <j-permission-button
                          :disabled="item.disabled"
                          :popConfirm="item.popConfirm"
                          :tooltip="{
                                                ...item.tooltip,
                                            }"
                          @click="item.onClick"
                          type="link"
                          style="padding: 0 5px"
                          :danger="item.key === 'delete'"
                      >
                        <template #icon>
                          <AIcon :type="item.icon"/>
                        </template>
                        {{ item.text }}
                      </j-permission-button>
                    </a-menu-item>
                  </a-menu>
                </template>
                <!-- 设备为平铺数据，普通表格负责表体滚动并遵循 noPagination。 -->
                <JProTable
                    ref="childDeviceRef"
                    :columns="tableColumns"
                    :loading="loading"
                    :dataSource="_dataSource"
                    :noPagination="true"
                    :params="params"
                    :mode="'TABLE'"
                    :scroll="edgeMapping ? { x: 1500 } : undefined"
                    :rowSelection="{
                                    selectedRowKeys: _selectedRowKeys,
                                    onChange: onSelectChange,
                                }"
                    :custom-row="customRow"
                >
                  <template #alertRender="{ onClose: clearSelection }">
                    <a-alert type="info">
                      <template #message>
                        <a-space wrap>
                          <span>{{ $t('IotDeviceList.toolbar.selected', { selected: _selectedRowKeys.length }) }}</span>
                          <j-permission-button
                              v-for="item in batchActions"
                              :key="item.key"
                              type="link"
                              size="small"
                              :danger="item.key === 'delete'"
                              :disabled="item.disabled"
                              :tooltip="item.disabled ? item.tooltip : undefined"
                              @click="item.onClick"
                          >
                            {{ item.text }}
                          </j-permission-button>
                        </a-space>
                      </template>
                      <template #action>
                        <a-button type="link" size="small" @click="clearSelection">
                          {{ $t('UnifiedDeviceList.clearSelection') }}
                        </a-button>
                      </template>
                    </a-alert>
                  </template>
                  <template #emptyText>
                    <CloudEmpty :search="emptyCreateSearch" :search-name="$t('Detail.index.957187-23')" />
                  </template>
                  <template #registryTime="slotProps">
                    <j-ellipsis>
                      {{
                        slotProps.registryTime
                            ? dayjs(
                                slotProps.registryTime,
                            ).format(
                                'YYYY-MM-DD HH:mm:ss',
                            )
                            : $t('comm.table.empty-2')
                      }}
                    </j-ellipsis
                    >
                  </template>
                  <template #id="scopedSlots">
                    <div
                        v-if="
                                            scopedSlots.Mappingtype !== 'auto'
                                        "
                        class="renderId"
                    >
                      <a-badge
                          :status="
                                                statusMap.get(
                                                    scopedSlots.state.value,
                                                )
                                            "
                      />
                      <a @click="onJump(scopedSlots.id)">
                        <j-ellipsis>
                          {{ scopedSlots?.id }}
                        </j-ellipsis>
                      </a>
                    </div>
                    <div v-else>{{ $t('Child.index.135369-7') }}</div>
                  </template>
                  <template #name="scopedSlots">
                    <j-ellipsis>{{
                        scopedSlots.name || $t('comm.table.empty')
                      }}
                    </j-ellipsis>
                  </template>
                  <template #productName="scopedSlots">
                    <j-ellipsis>{{
                        scopedSlots.productName || $t('comm.table.empty')
                      }}
                    </j-ellipsis>
                  </template>
                  <template #state="scopedSlots">
                    <a-tooltip
                        :title="scopedSlots.MappingError"
                    >
                      <a-tag
                          :color="
                                                stateMap.get(
                                                    scopedSlots.MappingStatus,
                                                )?.status
                                            "
                      >{{
                          stateMap.get(
                              scopedSlots.MappingStatus,
                          )?.text
                        }}
                      </a-tag
                      >
                    </a-tooltip>
                  </template>
                  <template #action="scopedSlots">
                    <div
                        v-if="!scopedSlots?.Mapping?.id"
                        class="left-drag"
                        @dragover.prevent
                        @drop="(e) => onDrop(e, scopedSlots)"
                    >
                      {{ $t('Child.index.135369-8') }}
                    </div>
                    <div
                        v-else
                        class="left-map"
                        @dragover.prevent
                        @drop="(e) => onCover(e, scopedSlots)"
                    >
                      <div style="display: flex">
                        <a-badge
                            :status="
                                                    statusMap.get(
                                                        scopedSlots?.Mapping.state
                                                            ?.value,
                                                    )
                                                "
                        />
                        <j-ellipsis>
                          {{
                            scopedSlots.Mapping.name
                          }}({{
                            scopedSlots.Mapping.id
                          }})
                        </j-ellipsis
                        >
                      </div>

                      <a-button
                          v-if="
                                                !scopedSlots.loading &&
                                                scopedSlots.MappingStatus ===
                                                    'error'
                                            "
                          type="link"
                          style="padding: 0"
                          @click="
                                                scopedSlots.action === 'drop'
                                                    ? onDrop('', scopedSlots)
                                                    : onDelete(scopedSlots, 'refresh')
                                            "
                      >
                        <AIcon type="RedoOutlined"/>
                      </a-button>
                      <a-button
                          v-if="!scopedSlots.loading"
                          type="link"
                          @click="onDelete(scopedSlots)"
                      >
                        <AIcon type="DeleteOutlined"/>
                      </a-button>
                      <a-spin v-if="scopedSlots.loading"/>
                    </div>
                  </template>
                  <template #describe="scopedSlots">
                    <j-ellipsis>{{
                        scopedSlots.describe || $t('comm.table.empty')
                      }}
                    </j-ellipsis>
                  </template
                  >
                </JProTable>
              </a-dropdown>
            </div>
            <a-space class="left-state">
              <a-badge status="success" :text="$t('Child.index.135369-9')"/>
              <a-badge status="error" :text="$t('Child.index.135369-10')"/>
              <a-badge status="warning" :text="$t('Child.index.135369-11')"/>
            </a-space>
            <div
                v-if="edgeMapping"
                class="left-bottom"
                @dragover.prevent
                @drop="onDropAuto"
            >
              {{ $t('Child.index.135369-12') }}
            </div>
          </div>
        </div>
</template>
<script setup lang="ts">
import { reactive, toRefs } from 'vue'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import type { useGatewayChildMapping } from './useGatewayChildMapping'
const props = defineProps<{ model: ReturnType<typeof useGatewayChildMapping> }>()
const { $t, isSaaS, edgeMapping, loading, batchActions, tableColumns, stateMap, statusMap, searchColumns, onSearch, onClick, menuVisible, handleVisible, _customRow, action, childDeviceRef, _dataSource, params, _selectedRowKeys, onSelectChange, handleRow, emptyCreateSearch, dayjs, onJump, onDrop, onCover, onDelete, onDropAuto } = toRefs(reactive(props.model))
function customRow(record: unknown) { return { onContextmenu: (event: MouseEvent) => handleRow.value(event, record) } }
</script>
<style scoped lang="less" src="./index.less"></style>
