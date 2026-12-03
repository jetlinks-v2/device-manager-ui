import { onMounted, ref } from "vue";
import { delRegion, updateRegion,getRegion } from "@device-manager-ui/api/geo/region";
import { useArea, useRegion } from "../hooks";
import { onlyMessage } from "@jetlinks-web/utils";
import { useI18n } from "vue-i18n";
import { usePermission } from '@jetlinks-web/hooks'
import { i18nText } from '@jetlinks-web-core/components'
import { Modal, type MenuProps } from 'ant-design-vue'

export function useRegionTree(emit: (event: 'select' | 'close', code?: string, node?: Record<string, any>) => void) {

  const { hasPerm } = usePermission(ref('system/Region:update'))
  const { hasPerm: canAdd } = usePermission(ref('system/Region:add'))
  const { hasPerm: canDelete } = usePermission(ref('system/Region:delete'))

  const { t: $t, locale } = useI18n();
  const regionState = useRegion();
  const treeData = ref<any[]>([]);
  const visible = ref<boolean>(false);
  const current = ref<any>({});
  const mode = ref<"add" | "edit">("add");
  const searchValue = ref<string>();
  const expandedKeys = ref<string[]>([]);
  const selectedKeys = ref<(string | number)[]>([]);


  const builtin = useArea();
  const { areaTree } = builtin;
  const displayName = (node: Record<string, any>) => i18nText(node.name, node.i18nMessages?.name, locale.value);



  const findNodeById = (nodes: any[], targetId: string | number): any => {
    for (const node of nodes) {
      if (node.id === targetId) {
        return node;
      }
      if (node.children && node.children.length > 0) {
        const found = findNodeById(node.children, targetId);
        if (found) {
          return found;
        }
      }
    }
    return null;
  };

  const onSave = async () => {
    visible.value = false;

    // 如果是编辑顶级节点，只更新该节点的数据，保留其children和展开状态
    if (mode.value === 'edit' && !current.value?.parentId) {
      // 获取最新的节点数据
      const resp = await getRegion({
        paging: false,
        terms: [{
          column: 'id',
          value: current.value.id,
          termType: "eq",
        }],
      });

      if (resp.success && resp.result && resp.result.length > 0) {
        const updatedData = resp.result[0];

        // 递归更新树节点，保留children
        const updateNodeData = (nodes: any[]): any[] => {
          return nodes.map(node => {
            if (node.id === current.value.id) {
              return {
                ...updatedData,
                key: updatedData.id,
                title: updatedData.name,
                isLeaf: node.isLeaf,
                children: node.children, // 保留原有的children
              };
            }
            if (node.children && node.children.length > 0) {
              return {
                ...node,
                children: updateNodeData(node.children)
              };
            }
            return node;
          });
        };

        treeData.value = updateNodeData(treeData.value);
      }
    }
    // 如果是添加顶级节点，重新加载根节点
    else if (mode.value === 'add' && !current.value?.parentId) {
      await handleSearch();
    }
    // 如果是添加或编辑子节点,重新加载父节点的子节点数据
    else {
      const parentNode = findNodeById(treeData.value, current.value.parentId);
      if (parentNode) {
        // 保存父节点下已展开的子节点ID
        const childExpandedKeys = expandedKeys.value.filter(key => {
          const node = findNodeById(parentNode.children || [], key);
          return !!node;
        });

        // 通过重新创建树结构来标记节点需要重新加载
        const markNodeForReload = (nodes: any[], targetId: string): any[] => {
          return nodes.map(node => {
            if (node.id === targetId) {
              // 删除children属性,标记为需要重新加载
              const { children, ...rest } = node;
              return rest;
            }
            if (node.children && node.children.length > 0) {
              return {
                ...node,
                children: markNodeForReload(node.children, targetId)
              };
            }
            return node;
          });
        };

        // 标记父节点需要重新加载
        treeData.value = markNodeForReload(treeData.value, current.value.parentId);

        // 重新加载父节点
        const reloadedParent = findNodeById(treeData.value, current.value.parentId);
        if (reloadedParent) {
          await onLoadData(reloadedParent);
        }

        // 递归重新加载已展开的子节点数据
        const reloadExpandedChildren = async (parentId: string) => {
          const parent = findNodeById(treeData.value, parentId);
          if (!parent || !parent.children || parent.children.length === 0) return;

          // 先收集需要重新加载的子节点ID
          const childrenToReload = parent.children
          .filter((child: { id: string }) => childExpandedKeys.includes(child.id))
          .map((child: { id: string }) => child.id);

          // 逐个标记并重新加载
          for (const childId of childrenToReload) {
            // 标记节点需要重新加载
            treeData.value = markNodeForReload(treeData.value, childId);

            // 重新获取节点并加载
            const childNode = findNodeById(treeData.value, childId);
            if (childNode) {
              await onLoadData(childNode);
              await reloadExpandedChildren(childId);
            }
          }
        };

        if (childExpandedKeys.length > 0) {
          await reloadExpandedChildren(current.value.parentId);
        }

        // 确保父节点保持展开状态
        if (!expandedKeys.value.includes(current.value.parentId)) {
          expandedKeys.value.push(current.value.parentId);
        }
      }
    }
    const selected = findNodeById(treeData.value, selectedKeys.value[0]);
    if (selected) emit('select', selected.code, selected);
  };

  const onClose = () => {
    visible.value = false;
    emit("close");
  };

  const onEdit = (_data: any) => {
    mode.value = "edit";
    current.value = _data;
    visible.value = true;
    selectedKeys.value = [_data.id];
    emit("select", _data?.code, _data);
  };

  const onRemove = async (id: string) => {
    const response = delRegion(id);
    response.then(async (resp) => {
      if (resp.success) {
        onlyMessage($t("LeftTree.index.191696-6"));

        // 从树中移除被删除的节点,保持其他节点的展开状态
        const removeNodeById = (nodes: any[], targetId: string): any[] => {
          return nodes.filter(node => {
            if (node.id === targetId) {
              return false;
            }
            if (node.children && node.children.length > 0) {
              node.children = removeNodeById(node.children, targetId);
            }
            return true;
          });
        };

        treeData.value = removeNodeById(treeData.value, id);

        // 从expandedKeys中移除被删除的节点
        expandedKeys.value = expandedKeys.value.filter(key => key !== id);

        // 删除当前节点或其祖先后，选择仍存在的节点。
        if (!findNodeById(treeData.value, selectedKeys.value[0])) {
          selectedKeys.value = [];
          // 默认选择第一个根节点
          const firstNode = treeData.value?.[0];
          if (firstNode) {
            selectedKeys.value = [firstNode.id];
            emit("select", firstNode.code, firstNode);
          } else {
            emit('select');
          }
        }
      }
    });
    return response;
  };

  const onAdd = (_data?: any) => {
    mode.value = "add";
    const _children = _data ? _data.children || [] : treeData.value;
    const lastItem = _children.length ? _children[_children.length - 1] : null;
    const sortIndex = lastItem ? lastItem.sortIndex + 1 : 1;
    current.value = _data
      ? {
          parentId: _data.id,
          parentFullName: _data.fullName,
          sortIndex: sortIndex,
        }
      : {
          parentId: undefined,
          parentFullName: undefined,
          sortIndex: sortIndex,
        };

    visible.value = true;
  };

  const onDrop = (info: any) => {
    const dropKey = info.node.key;
    const dragKey = info.dragNode.key;
    const dropPos = info.node.pos.split("-");
    const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1]);

    const loop = (
      data: any,
      key: string | number,
      callback: any,
      parent?: any,
    ) => {
      data.forEach((item: any, index: number) => {
        if (item.id === key) {
          return callback(item, index, data, parent);
        }
        if (item.children) {
          return loop(item.children, key, callback, item);
        }
      });
    };
    const data = [...treeData.value];
    // // Find dragObject
    let dragObj: any;
    loop(data, dragKey, (item: any, index: number, arr: any[]) => {
      arr.splice(index, 1);
      dragObj = item;
    });

    if (!info.dropToGap) {
      // Drop on the content
      loop(data, dropKey, (item: any) => {
        item.children = item.children || [];
        /// where to insert 示例添加到头部，可以是随意位置
        dragObj.parentId = item.id;
        item.children.unshift(dragObj);
        item.children = item.children.map((cl: any, clIndex: number) => {
          cl.sortIndex = clIndex + 1;
          return cl;
        });
        updateRegion(dragObj);
      });
    } else if (
      (info.node.children || []).length > 0 && // Has children
      info.node.expanded && // Is expanded
      dropPosition === 1 // On the bottom gap
    ) {
      loop(
        data,
        dropKey,
        (item: any, index: number, _data: any[], parent: any) => {
          item.children = item.children || [];
          // where to insert 示例添加到头部，可以是随意位置
          dragObj.parentId = item.parentId;
          item.children = item.children.map((cl: any, clIndex: number) => {
            cl.sortIndex = clIndex + 1;
            return cl;
          });

          _data.splice(index + 1, 0, dragObj);
          // 获取item的父级，将dragObj放入同级
          updateRegion(item);
          updateRegion(dragObj);
        },
      );
    } else {
      loop(
        data,
        dropKey,
        (_item: any, index: number, arr: any[], parent: any) => {
          dragObj.parentId = parent ? parent.id : "";
          dragObj.sortIndex = dropPosition === -1 ? index : index + 1;
          arr.splice(dragObj.sortIndex, 0, dragObj);
          const sortArray = arr.map((cl: any, clIndex: number) => {
            cl.sortIndex = clIndex + 1;
            return cl;
          });
          if (parent) {
            parent.children = sortArray;
            updateRegion(parent);
          } else {
            updateRegion(arr);
          }
        },
      );
    }

    treeData.value = data;
  };

  /**
   * 区域选择
   */
  const areaSelect = (key: (string | number)[], { node }: { node: Record<string, any> }) => {
    if (!key.length) return;
    selectedKeys.value = key;
    emit("select", node?.code, node);
  };

  const treeLoading = ref(false);
  const treeFailed = ref(false);
  const handleSearch = async () => {
    treeLoading.value = true;
    treeFailed.value = false;
    try {
      await loadRootRegions();
    } catch {
      treeFailed.value = true;
    } finally {
      treeLoading.value = false;
    }
  };

  const loadRootRegions = async () => {
    // 只加载根节点数据（level = 1 或 parentId 为空的节点）
    const resp = await getRegion({
      paging: false,
      sorts: [{name: "sortIndex", order: "asc"}],
      terms: [{
        column: 'level',
        value: 1,
        termType: "eq",
      }],
    });

    if (!resp.success) throw new Error('Regions unavailable');
    if (resp.success) {
      // 处理根节点数据，设置异步加载所需的属性
      const rootNodes = (resp.result || []).map((item: any) => ({
        ...item,
        key: item.id,
        title: item.name,
        isLeaf: false, // 默认都不是叶子节点，允许展开查询
        // children设置为undefined表示未加载,空数组表示已加载但没有子节点
      }));

      treeData.value = rootNodes;

      // 默认选择第一个数据
      const dt = treeData.value?.[0];
      if (dt) {
        selectedKeys.value = dt?.id ? [dt?.id] : [];
        emit("select", dt?.code, dt);
      } else {
        selectedKeys.value = [];
        emit('select');
      }
    }
  };

  // 异步加载子节点数据
  const onLoadData = async (treeNode: any) => {
    return new Promise<void>(async (resolve) => {
      // 修改检查逻辑:只要children不是undefined,就说明已经加载过
      if (treeNode.children !== undefined && treeNode.children !== null) {
        resolve();
        return;
      }

      try {
        const params = {
          paging: false,
          sorts: [{name: "sortIndex", order: "asc"}],
          terms: [{
            column: 'parentId',
            value: treeNode.id,
            termType: "eq",
          }],
        };

        const resp = await getRegion(params);
        if (resp.success) {
          const children = (resp.result || []).map((item: any) => ({
            ...item,
            key: item.id,
            title: item.name,
            isLeaf: false, // 默认都不是叶子节点，允许展开查询
          }));

          // 递归更新树节点
          const updateTreeNode = (nodes: any[], targetId: string, newChildren: any[]): any[] => {
            return nodes.map(node => {
              if (node.id === targetId) {
                return {
                  ...node,
                  // 不管有没有子节点,都设置为数组,表示已加载
                  children: newChildren,
                  isLeaf: newChildren.length === 0
                };
              }
              if (node.children && node.children.length > 0) {
                return {
                  ...node,
                  children: updateTreeNode(node.children, targetId, newChildren)
                };
              }
              return node;
            });
          };

          // 更新树数据
          treeData.value = updateTreeNode(treeData.value, treeNode.id, children);
        }
      } catch (error) {
        console.error('加载子节点失败:', error);
      }

      resolve();
    });
  };

  const openSave = (geoJson?: Record<string, any>) => {
    if (geoJson && regionState.saveCache) {
      regionState.saveCache.geoJson = geoJson;
    }
    current.value = regionState.saveCache;
    visible.value = true;
    regionState.treeMask = false;
  };



  onMounted(() => {
    handleSearch();
  });
  const editSelected = () => {
    const selected = findNodeById(treeData.value, selectedKeys.value[0]);
    if (selected) onEdit(selected);
  };
  const onNodeAction = ({ key }: Parameters<NonNullable<MenuProps['onClick']>>[0], node: Record<string, any>) => {
    if (key === 'edit') onEdit(node);
    else if (key === 'add') onAdd(node);
    else if (key === 'delete') Modal.confirm({
      title: $t('LeftTree.index.191696-5'),
      onOk: () => onRemove(node.id),
    });
  };
  return { builtin, displayName, searchValue, onAdd, treeData, expandedKeys, selectedKeys, onLoadData, onDrop, areaSelect, visible, mode, current, areaTree, onSave, onClose, openSave, hasPerm, canAdd, canDelete, onNodeAction, editSelected, treeLoading, treeFailed, handleSearch };
}
