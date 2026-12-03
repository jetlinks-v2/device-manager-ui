import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { cloneDeep } from "lodash-es";
import { delRegion, updateRegionOrder, getRegionList, getRegionDetail } from "@device-manager-ui/api/geo/region";
import { useArea, useRegion } from "../hooks";
import { onlyMessage } from "@jetlinks-web/utils";
import { useI18n } from "vue-i18n";
import { usePermission } from '@jetlinks-web/hooks'
import { i18nText } from '@jetlinks-web-core/components'
import { Modal, type MenuProps } from 'ant-design-vue'

const INITIAL_EXPAND_DEPTH = 2;

export function useRegionTree(emit: { (event: 'select', code?: string, node?: Record<string, any>): void; (event: 'close'): void; (event: 'loading', value: boolean): void }) {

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

  const detailFailed = ref(false), reordering = ref(false);
  let detailGeneration = 0;
  let selectedReadId: string | undefined;
  onBeforeUnmount(() => { detailGeneration++ });

  async function selectRegion(node: Record<string, any>, editing = false) {
    if (!editing && selectedReadId === node.id) return;
    selectedReadId = node.id;
    const sequence = ++detailGeneration;
    selectedKeys.value = [node.id];
    detailFailed.value = false;
    emit('loading', true);
    try {
      const response = await getRegionDetail(node.id);
      if (sequence !== detailGeneration) return;
      if (!response.success || !response.result) throw new Error('Region detail unavailable');
      if (editing) {
        mode.value = 'edit';
        current.value = response.result;
        visible.value = true;
      }
      emit('select', response.result.code, response.result);
    } catch {
      if (sequence === detailGeneration) { selectedReadId = undefined; detailFailed.value = true; emit('select'); }
    } finally { if (sequence === detailGeneration) emit('loading', false); }
  }
  const retrySelection = () => {
    const selected = findNodeById(treeData.value, selectedKeys.value[0]);
    if (selected) return selectRegion(selected);
  };
  const filteredTreeData = computed(() => {
    const query = searchValue.value?.trim().toLocaleLowerCase();
    if (!query) return treeData.value;
    const filter = (nodes: any[]): any[] => nodes.flatMap(node => {
      if (`${displayName(node)} ${node.name} ${node.code}`.toLocaleLowerCase().includes(query)) return [node];
      const children = filter(node.children || []);
      return children.length ? [{ ...node, children }] : [];
    });
    return filter(treeData.value);
  });
  const treeExpandedKeys = computed({
    get: () => {
      if (!searchValue.value?.trim()) return expandedKeys.value;
      const branches = (nodes: any[]): string[] => nodes.flatMap(node => node.children?.length ? [node.id, ...branches(node.children)] : []);
      return branches(filteredTreeData.value);
    },
    set: keys => { if (!searchValue.value?.trim()) expandedKeys.value = keys; },
  });

  const onSave = async () => {
    visible.value = false;

    // 如果是编辑顶级节点，只更新该节点的数据，保留其children和展开状态
    if (mode.value === 'edit' && !current.value?.parentId) {
      // 获取最新的节点数据
      const resp = await getRegionList({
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
    if (selected) await selectRegion(selected);
  };

  const onClose = () => {
    visible.value = false;
    emit("close");
  };

  const onEdit = (_data: any) => selectRegion(_data, true);

  const onRemove = async (id: string) => {
    const response = delRegion(id);
    return response.then(async (resp) => {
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
            await selectRegion(firstNode);
          } else {
            detailGeneration++;
            emit('loading', false);
            emit('select');
          }
        }
      }
    });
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

  const onDrop = async (info: any) => {
    if (reordering.value || searchValue.value?.trim()) return;
    const data = cloneDeep(treeData.value);
    const locate = (nodes: any[], id: string, parent?: any): { nodes: any[]; index: number; node: any; parent?: any } | undefined => {
      for (let index = 0; index < nodes.length; index++) {
        if (nodes[index].id === id) return { nodes, index, node: nodes[index], parent };
        const found = locate(nodes[index].children || [], id, nodes[index]);
        if (found) return found;
      }
    };
    const source = locate(data, info.dragNode.key);
    if (!source || source.node.id === info.node.key || locate(source.node.children || [], info.node.key)) return;
    source.nodes.splice(source.index, 1);
    const target = locate(data, info.node.key);
    if (!target) return;
    const position = info.dropPosition - Number(info.node.pos.split('-').at(-1));
    const inside = !info.dropToGap || (position === 1 && info.node.expanded && target.node.children?.length);
    const destination = inside ? (target.node.children ||= []) : target.nodes;
    source.node.parentId = inside ? target.node.id : (target.node.parentId || '');
    destination.splice(inside ? 0 : target.index + (position < 0 ? 0 : 1), 0, source.node);
    if (source.parent) source.parent.isLeaf = source.nodes.length === 0;
    if (inside) target.node.isLeaf = false;
    const updates = new Map<string, { id: string; parentId: string; sortIndex: number }>();
    for (const siblings of new Set<any[]>([source.nodes, destination])) siblings.forEach((node, index) => {
      node.sortIndex = index + 1;
      const original = locate(treeData.value, node.id)?.node;
      if (original?.sortIndex !== node.sortIndex || (original?.parentId || '') !== (node.parentId || ''))
        updates.set(node.id, { id: node.id, parentId: node.parentId || '', sortIndex: node.sortIndex });
    });
    reordering.value = true;
    try {
      const response = await updateRegionOrder([...updates.values()]);
      if (!response.success) throw new Error('Region order was not saved');
      treeData.value = data;
    } catch {
      await handleSearch();
    } finally { reordering.value = false; }
  };

  /**
   * 区域选择
   */
  const areaSelect = (key: (string | number)[], { node }: { node: Record<string, any> }) => {
    if (!key.length) return;
    return selectRegion(node);
  };

  const selectById = (id: string) => {
    const node = findNodeById(treeData.value, id);
    searchValue.value = undefined;
    let parentId = node?.parentId;
    const visited = new Set<string>();
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      parentId = findNodeById(treeData.value, parentId)?.parentId;
    }
    expandedKeys.value = [...new Set([...expandedKeys.value, ...visited])];
    return selectRegion(node || { id });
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
    // One bounded-depth query opens province/city levels without a request for every branch.
    const response = await getRegionList({
      paging: false,
      sorts: [{ name: 'sortIndex', order: 'asc' }],
      terms: [{ column: 'level', value: INITIAL_EXPAND_DEPTH + 1, termType: 'lte' }],
    });
    if (!response.success) throw new Error('Regions unavailable');
    const nodes = (response.result || []).map((item: any) => ({ ...item, key: item.id, title: item.name, isLeaf: false }));
    const indexed = new Map<string, any>(nodes.map((node: any) => [node.id, node]));
    for (const node of nodes) {
      const parent = indexed.get(node.parentId);
      if (parent) (parent.children ||= []).push(node);
    }
    for (const node of nodes) {
      if (node.level <= INITIAL_EXPAND_DEPTH && !node.children) { node.children = []; node.isLeaf = true; }
    }
    treeData.value = nodes.filter((node: any) => node.level === 1);
    expandedKeys.value = nodes.filter((node: any) => node.level <= INITIAL_EXPAND_DEPTH && node.children?.length).map((node: any) => node.id);
    selectedReadId = undefined;
    const first = treeData.value[0];
    if (first) {
      // Detail/geometry work must not keep the independently usable directory behind its skeleton.
      void selectRegion(first);
    } else {
      selectedKeys.value = [];
      detailGeneration++;
      emit('loading', false);
      emit('select');
    }
  };

  // Let Ant Tree retain failed nodes as unloaded so expansion can retry.
  const onLoadData = async (treeNode: any) => {
    if (treeNode.children != null) return;
    const response = await getRegionList({
      paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }],
      terms: [{ column: 'parentId', value: treeNode.id, termType: 'eq' }],
    });
    if (!response.success) throw new Error('Regions unavailable');
    const children = (response.result || []).map((item: any) => ({ ...item, key: item.id, title: item.name, isLeaf: false }));
    const update = (nodes: any[]): any[] => nodes.map(node => node.id === treeNode.id
      ? { ...node, children, isLeaf: !children.length }
      : node.children?.length ? { ...node, children: update(node.children) } : node);
    treeData.value = update(treeData.value);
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
  return { builtin, displayName, searchValue, filteredTreeData, treeExpandedKeys, detailFailed, retrySelection, reordering, onAdd, treeData, expandedKeys, selectedKeys, onLoadData, onDrop, areaSelect, selectById, visible, mode, current, areaTree, onSave, onClose, openSave, hasPerm, canAdd, canDelete, onNodeAction, editSelected, treeLoading, treeFailed, handleSearch };
}
