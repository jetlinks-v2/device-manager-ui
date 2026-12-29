<template>
  <div class="device-relationship">
    <a-alert v-if="failed || directoryFailed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="reloadOrganizations">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
    <div class="sections-container">
      <!-- 正向关系部分 -->
      <template v-if='isRelation'>
        <div class="section-card">
          <div class="section-header">
            <div class="header-left">
              <div class="section-title">
                <TitleComponent :data="$t('DeviceRelationship.index.710824-0')">
                  <template #extra>
                    <a-tooltip :title="$t('DeviceRelationship.index.710824-12')">
                      <AIcon type="QuestionCircleOutlined" class="help-icon"/>
                    </a-tooltip>
                  </template>
                </TitleComponent>
              </div>
            </div>
            <j-permission-button
              hasPermission="device/Instance:update"
              type="text"
              @click="handleEditRelationship"
              class="edit-icon"
            >
              <AIcon type="FormOutlined"/>
            </j-permission-button>
          </div>
          <div class="section-content">
            <div class="relation-count">
              <div>{{ $t('DeviceRelationship.index.710824-1') }}</div>
              <div class="count-num">{{ relationCount }}</div>
            </div>
            <div class="relation-list" v-if='relationshipData.length > 0'>
              <div
                v-for="item in relationshipData"
                :key="item.objectId"
                :class="{'relation-item': true, 'relation-item-unrelated': !item.related}"
              >
                <div class="relation-label">{{ item.relationName }}</div>
                <div class="relation-value">{{ relatedNames(item.related) }}</div>
              </div>
            </div>
            <div v-else style='margin-top: 50px'>
              <j-empty />
            </div>
          </div>
        </div>
      </template>

      <!-- 组织部分 -->
      <div class="section-card">
        <div class="section-header">
          <div class="header-left">
            <div class="section-title">
              <TitleComponent :data="$t('DeviceRelationship.index.710824-2')" />
            </div>
          </div>
          <j-permission-button
            hasPermission="device/Instance:update"
            type="text"
            @click="handleEditOrganization"
            class="edit-icon"
          >
            <AIcon type="FormOutlined"/>
          </j-permission-button>
        </div>
        <div class="section-content">
          <TreeList
            :data="organizationTreeData"
            :loading="loadingOrganization"
            :bindOrgList="bindOrgList"
            @view-change="handleOrganizationViewChange"
          >
            <template #extra-controls>
              <AIcon type="UnorderedListOutlined" class="list-icon"/>
            </template>
            <template #header-extra>
              <div class="organization-count">
                {{ $t('DeviceRelationship.index.710824-3') }}
                <span class="count-num">{{ bindOrgList?.length }}</span>
              </div>
            </template>
            <template #actions="{ item, level }">
              <a-tag
                v-for="permission in organizationPermissions(item)"
                :key="permission"
              >
                {{ permissionLabel(permission) }}
              </a-tag>
            </template>
            <template #empty>
              <div class="empty-text">{{ $t('DeviceRelationship.index.710824-4') }}</div>
            </template>
          </TreeList>
        </div>
      </div>

      <!-- 分组部分（暂未启用，如需启用请同步补全国际化文案）-->
      <!-- <div class="section-card">
        <div class="section-header">
          <div class="header-left">
            <div class="section-title">
              <TitleComponent :data="$t('DeviceRelationship.index.710824-5')">
                <template #extra>
                  <AIcon type="QuestionCircleOutlined" class="help-icon"/>
                </template>
              </TitleComponent>
            </div>
          </div>
          <AIcon type="FormOutlined" class="edit-icon" @click="handleEditGroup"/>
        </div>
        <div class="section-content">
          <TreeList
            :data="groupTreeData"
            :loading="loading.groups"
            @view-change="handleGroupViewChange"
          >
            <template #header-extra>
              <div class="group-count">
                {{ $t('DeviceRelationship.index.710824-6') }}
                <span class="count-num">{{ groupCount }}</span>
              </div>
            </template>
            <template #actions="{ item, level }">
              <a-button type="text" size="small" class="action-view">
                {{ $t('DeviceRelationship.index.710824-8') }}
              </a-button>
            </template>
            <template #empty>
              <div class="empty-text">{{ $t('DeviceRelationship.index.710824-7') }}</div>
            </template>
          </TreeList>
        </div>
      </div> -->
    </div>
  </div>

  <RelationshipEditModal
      v-if="showRelationshipModal"
      @close="showRelationshipModal = false"
      @save="handleSaveRelationship"
  />

  <OrganizationEditModal
      v-if="showOrganizationModal"
      :bindOrgList="bindOrgListWithAuth"
      @close="showOrganizationModal = false"
      @save="handleSaveOrganization"
  />

  <GroupEditModal
      v-if="showGroupModal"
      @close="showGroupModal = false"
      @save="handleSaveGroup"
  />

</template>

<script setup lang="ts">
import RelationshipEditModal from './components/RelationshipEditModal.vue'
import OrganizationEditModal from './components/OrganizationEditModal.vue'
import GroupEditModal from './components/GroupEditModal.vue'
import TreeList from './components/TreeList.vue'
import { useDeviceRelationships } from './useDeviceRelationships'


const { relatedNames, organizationPermissions, permissionLabel, failed, directoryFailed, reloadOrganizations, $t, showRelationshipModal, showOrganizationModal, showGroupModal, loading, permissionMap, isRelation, loadingOrganization, bindOrgAuthList, bindOrgList, bindOrgListWithAuth, organizationTreeData, relationshipData, relationCount, handleOrganizationViewChange, handleGroupViewChange, handleEditRelationship, handleEditOrganization, handleEditGroup, handleSaveRelationship, handleSaveOrganization, handleSaveGroup } = useDeviceRelationships()

</script>

<style lang="less" scoped src="./DeviceRelationships.less"></style>
