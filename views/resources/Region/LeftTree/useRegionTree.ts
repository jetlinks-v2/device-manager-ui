import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { cloneDeep } from "lodash-es";
import { delRegion, updateRegionState, updateRegionOrder, getRegionDetail, streamRegionList } from "@device-manager-ui/api/geo/region";
import { useArea, useRegion } from "../hooks";
import { onlyMessage } from "@jetlinks-web-core/utils";
import { useI18n } from "vue-i18n";
import { usePermission } from '@jetlinks-web-core/hooks'
import { i18nText } from '@jetlinks-web-core/components'
import { Modal, type MenuProps } from 'ant-design-vue'

const INITIAL_EXPAND_DEPTH = 2;

export function useRegionTree(emit: { (event: 'select', code?: string, node?: Record<string, any>): void; (event: 'close'): void; (event: 'loading', value: boolean): void }) {

  const { hasPerm } = usePermission(ref('system/Region:update'))
  const { hasPerm: canAdd } = usePermission(ref('system/Region:add'))
  const { hasPerm: canDelete } = usePermission(ref('system/Region:delete'))

  const { t: $t, locale } = useI18n();
  const regionState = useRegion();
  const treeData = shallowRef<any[]>([]);
  const visible = ref<boolean>(false);
  const current = ref<any>({});
  const mode = ref<"add" | "edit">("add");
  const searchValue = ref<string>();
  const expandedKeys = ref<string[]>([]);
  const selectedKeys = ref<(string | number)[]>([]);
  const changingStateId = ref<string>();


  const builtin = useArea();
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
  let editGeneration = 0;
  const editLoading = ref(false);
  const editFailed = ref(false);
  function resetEdit() {
    editGeneration++;
    editLoading.value = false;
    editFailed.value = false;
  }
  let selectedReadId: string | undefined;
  let directoryGeneration = 0;
  let directoryController: AbortController | undefined;
  onBeforeUnmount(() => { detailGeneration++; editGeneration++; directoryGeneration++; directoryController?.abort(); });

  async function selectRegion(node: Record<string, any>) {
    if (selectedReadId === node.id) return;
    if (editLoading.value || editFailed.value) {
      resetEdit();
      visible.value = false;
    }
    selectedReadId = node.id;
    const sequence = ++detailGeneration;
    selectedKeys.value = [node.id];
    detailFailed.value = false;
    emit('loading', true);
    try {
      const response = await getRegionDetail(node.id);
      if (sequence !== detailGeneration) return;
      if (!response.success || !response.result) throw new Error('Region detail unavailable');
      const detail = response.result;
      const hiddenParent = detail.parentId && !findNodeById(treeData.value, detail.parentId);
      emit('select', detail.code, hiddenParent ? { ...detail, parentId: undefined } : detail);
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
    selectedReadId = undefined;
    await handleSearch();
  };

  const onClose = () => {
    resetEdit();
    visible.value = false;
    emit("close");
  };

  const onEdit = async (node: Record<string, any>) => {
    // 绘图草稿只能从地图的 openSave 返回，普通编辑不能接管这次会话。
    if (regionState.treeMask || !hasPerm.value || !node.id) return;
    const sequence = ++editGeneration;
    mode.value = 'edit';
    current.value = { id: node.id };
    editLoading.value = true;
    editFailed.value = false;
    visible.value = true;
    try {
      const response = await getRegionDetail(node.id);
      if (sequence !== editGeneration || regionState.treeMask) return;
      if (!response?.success || (response.status != null && response.status !== 200) || response.result?.id !== node.id) {
        editFailed.value = true;
        return;
      }
      current.value = response.result;
    } catch {
      if (sequence === editGeneration) editFailed.value = true;
    } finally {
      if (sequence === editGeneration) {
        editLoading.value = false;
        if (regionState.treeMask) visible.value = false;
      }
    }
  };

  const retryEdit = () => {
    if (visible.value && editFailed.value) return onEdit(current.value);
  };

  const onRemove = async (id: string) => {
    if (!canDelete.value) return;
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
    if (regionState.treeMask || !canAdd.value || _data?.state?.value === 'disabled') return;
    resetEdit();
    mode.value = "add";
    const _children = _data ? _data.children || [] : treeData.value.filter(node => !node.parentId);
    const lastItem = _children.length ? _children[_children.length - 1] : null;
    const sortIndex = lastItem ? lastItem.sortIndex + 1 : 1;
    current.value = { parentId: _data?.id, sortIndex };

    visible.value = true;
  };

  const onDrop = async (info: any) => {
    if (!hasPerm.value || reordering.value || searchValue.value?.trim()) return;
    const data = cloneDeep(treeData.value);
    const locate = (nodes: any[], id: string, parent?: any): { nodes: any[]; index: number; node: any; parent?: any } | undefined => {
      for (let index = 0; index < nodes.length; index++) {
        if (nodes[index].id === id) return { nodes, index, node: nodes[index], parent };
        const found = locate(nodes[index].children || [], id, nodes[index]);
        if (found) return found;
      }
    };
    const source = locate(data, info.dragNode.key);
    if (!source || (!source.parent && source.node.parentId) || source.node.id === info.node.key || locate(source.node.children || [], info.node.key)) return;
    source.nodes.splice(source.index, 1);
    const target = locate(data, info.node.key);
    if (!target) return;
    const position = info.dropPosition - Number(info.node.pos.split('-').at(-1));
    const inside = !info.dropToGap || (position === 1 && info.node.expanded && target.node.children?.length);
    if (!inside && !target.parent && target.node.parentId) return;
    const destination = inside ? (target.node.children ||= []) : target.nodes;
    source.node.parentId = inside ? target.node.id : (target.node.parentId || '');
    destination.splice(inside ? 0 : target.index + (position < 0 ? 0 : 1), 0, source.node);
    if (source.parent) source.parent.isLeaf = source.nodes.length === 0;
    if (inside) target.node.isLeaf = false;
    const updates = new Map<string, { id: string; parentId: string; sortIndex: number }>();
    for (const siblings of new Set<any[]>([source.nodes, destination])) siblings.filter(node => siblings !== data || !node.parentId).forEach((node, index) => {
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
    if (!node) return;
    let parentId = node.parentId;
    const visited = new Set<string>();
    while (parentId && !visited.has(parentId)) {
      const parent = findNodeById(treeData.value, parentId);
      if (!parent) break;
      visited.add(parentId);
      parentId = parent.parentId;
    }
    expandedKeys.value = [...new Set([...expandedKeys.value, ...visited])];
    return selectRegion(node);
  };

  const treeLoading = ref(true);
  const treeFailed = ref(false);
  const handleSearch = async () => {
    const sequence = ++directoryGeneration;
    detailGeneration++; selectedReadId = undefined;
    emit('loading', false);
    detailFailed.value = false;
    directoryController?.abort(); directoryController = new AbortController();
    treeLoading.value = true;
    treeFailed.value = false;
    try {
      await loadRootRegions(directoryController.signal, sequence);
    } catch {
      if (sequence === directoryGeneration) treeFailed.value = true;
    } finally {
      if (sequence === directoryGeneration) treeLoading.value = false;
    }
  };

  const loadRootRegions = async (signal: AbortSignal, sequence: number) => {
    const rows: any[] = [];
    await streamRegionList({ sorts: [{ name: 'sortIndex', order: 'asc' }, { name: 'id', order: 'asc' }] },
      batch => { if (sequence === directoryGeneration) rows.push(...batch); }, signal);
    if (sequence !== directoryGeneration) return;
    const nodes = rows.map(item => ({ ...item, key: item.id, title: item.name }));
    const indexed = new Map<string, any>(nodes.map(node => [node.id, node]));
    for (const node of nodes) {
      const parent = indexed.get(node.parentId);
      if (parent) (parent.children ||= []).push(node);
    }
    for (const node of nodes) node.isLeaf = !node.children?.length;
    const firstLoad = !treeData.value.length;
    expandedKeys.value = firstLoad
      ? nodes.filter(node => node.level <= INITIAL_EXPAND_DEPTH && !node.isLeaf).map(node => node.id)
      : expandedKeys.value.filter(id => indexed.get(id)?.children?.length);
    // Commit a complete tree once; network chunks must not insert/reflow rows under the reader.
    // A directly granted node can be visible without any of its ancestors.
    treeData.value = nodes.filter(node => !indexed.has(node.parentId));
    const selected = indexed.get(String(selectedKeys.value[0])) || treeData.value[0];
    if (selected) void selectRegion(selected);
    else {
      selectedKeys.value = [];
      detailGeneration++;
      emit('loading', false);
      emit('select');
    }
  };

  const openSave = (geoJson?: Record<string, any>) => {
    resetEdit();
    if (geoJson && regionState.saveCache) {
      regionState.saveCache.geoJson = geoJson;
    }
    // 保留原详情用于取消和变更比较，草稿由编辑会话恢复。
    visible.value = true;
    regionState.treeMask = false;
  };



  onMounted(() => {
    handleSearch();
  });
  watch(locale, () => { if (treeData.value.length) void handleSearch(); });
  const editSelected = () => {
    const selected = findNodeById(treeData.value, selectedKeys.value[0]);
    if (selected) return onEdit(selected);
  };
  const onNodeAction = async ({ key }: Parameters<NonNullable<MenuProps['onClick']>>[0], node: Record<string, any>) => {
    if (key === 'edit') return onEdit(node);
    else if (key === 'add') onAdd(node);
    else if (key === 'state' && hasPerm.value && node.state && !changingStateId.value) {
      changingStateId.value = node.id;
      try {
        const response = await updateRegionState(node.id, node.state.value === 'disabled' ? 'enabled' : 'disabled');
        if (response.success) {
          onlyMessage($t('Save.index.968210-20'));
          await handleSearch();
        }
      } finally { changingStateId.value = undefined; }
    }
    else if (key === 'delete' && canDelete.value) Modal.confirm({
      title: $t('LeftTree.index.191696-5'),
      onOk: () => onRemove(node.id),
    });
  };
  return {
    builtin, displayName, searchValue, filteredTreeData, treeExpandedKeys, detailFailed, retrySelection,
    reordering, changingStateId, onAdd, treeData, expandedKeys, selectedKeys, onDrop, areaSelect, selectById,
    visible, mode, current, editLoading, editFailed, retryEdit, onSave, onClose, openSave, hasPerm, canAdd,
    canDelete, onNodeAction, editSelected, treeLoading, treeFailed, handleSearch,
  };
}
