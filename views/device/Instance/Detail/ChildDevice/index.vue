 <template>

    <DefineEmptyCreateAction1>
      <j-permission-button
          type="primary"
          v-if="
              detail?.accessProvider === 'official-edge-gateway'
          "
          hasPermission="device/Instance:update"
          @click="
              _current = {};
              childVisible = true;
          "
          >{{ $t('ChildDevice.index.370771-0') }}</j-permission-button
      >
    </DefineEmptyCreateAction1>
    <DefineEmptyCreateAction2>
      <j-permission-button
          type="primary"
          @click="visible = true"
          hasPermission="device/Instance:update"
      >
          {{ $t('ChildDevice.index.370771-1') }}</j-permission-button
      >
    </DefineEmptyCreateAction2>
    <SaveChild
        v-if="childVisible"
        @close-child-save="closeChildSave"
        :childData="_current"
    />
    <div v-else>
        <pro-search
            :columns="columns"
            target="child-device"
            @search="handleSearch"
            class="device-child-device-search"
            type="simple"
        />
        <!-- <a-divider /> -->
        <JProTable
            ref="childDeviceRef"
            :columns="columns"
            :request="query"
            :bodyStyle="{
                padding: 0,
            }"
            :defaultParams="{
                terms: [
                    {
                        column: 'parentId',
                        value: detail?.id || '',
                        termType: 'eq',
                    },
                ],
            }"
            :rowSelection="{
                selectedRowKeys: _selectedRowKeys,
                onChange: onSelectChange,
            }"
            :params="params"
            mode='TABLE'
        >
          <template #emptyText>
            <CloudEmpty :search="params?.terms" :search-name="$t('Detail.index.957187-23')">
              <a-space><EmptyCreateButtonAction1 /><EmptyCreateButtonAction2 /></a-space>
            </CloudEmpty>
          </template>
            <template #headerRightRender>
                <a-space>
                    <EmptyCreateButtonAction1 v-if="
                            detail?.accessProvider === 'official-edge-gateway'
                        " />
                    <EmptyCreateButtonAction2 />
                    <j-permission-button
                        type="primary"
                        hasPermission="device/Instance:update"
                        :popConfirm="{
                            title: $t('ChildDevice.index.370771-2'),
                            onConfirm: handleUnBind,
                        }"
                        >{{ $t('ChildDevice.index.370771-3') }}</j-permission-button
                    >
                </a-space>
            </template>
            <template #registryTime="slotProps">
                {{
                    slotProps.registryTime
                        ? dayjs(slotProps.registryTime).format(
                              'YYYY-MM-DD HH:mm:ss',
                          )
                        : ''
                }}
            </template>
            <template #state="slotProps">
                <a-badge
                    :text="slotProps.state.text"
                    :status="statusMap.get(slotProps.state.value)"
                />
            </template>
            <template #action="slotProps">
                <a-space :size="16">
                    <template
                        v-for="i in getActions(slotProps)"
                        :key="i.key"
                    >
                        <j-permission-button
                            v-if="
                                i.key !== 'update' ||
                                detail.accessProvider ===
                                    'official-edge-gateway'
                            "
                            :disabled="i.disabled"
                            :popConfirm="i.popConfirm"
                            :tooltip="{
                                ...i.tooltip,
                            }"
                            @click="i.onClick"
                            type="link"
                            style="padding: 0px"
                            :hasPermission="'device/Instance:' + i.key"
                        >
                            <template #icon>
                                <AIcon :type="i.icon" />
                            </template>
                        </j-permission-button>
                    </template>
                </a-space>
            </template>
        </JProTable>
        <BindChildDevice
            v-if="visible"
            :parentIds="parentIds"
            @change="closeBindDevice"
        />
    </div>
</template>

<script setup lang="ts">
import BindChildDevice from './BindChildDevice/index.vue';
import SaveChild from './SaveChild/index.vue';
import { useDeviceChildren } from './useDeviceChildren'


const { busy, failed, dayjs, query, $t, detail, childVisible, statusMap, childDeviceRef, params, _selectedRowKeys, visible, _current, parentIds, columns, getActions, handleSearch, onSelectChange, handleUnBind, closeBindDevice, closeChildSave, DefineEmptyCreateAction1, EmptyCreateButtonAction1, DefineEmptyCreateAction2, EmptyCreateButtonAction2 } = useDeviceChildren()

</script>

<style lang="less" src="./DeviceChildren.less"></style>
