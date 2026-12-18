export interface TreeNode { id: string; name: string; children?: TreeNode[]; visible?: boolean }

/** 纯树过滤保留命中的祖先与原数据，缺失值按空文本处理。 */
export function treeFilter<T extends { id: string; name: string; children?: T[]; visible?: boolean }>(data: T[], filter: string, field: keyof T): T[] {
  return data.flatMap(node => {
    const children = node.children ? treeFilter(node.children, filter, field) : undefined
    const visible = String(node[field] ?? '').includes(filter) || !!children?.length
    return visible ? [{ ...node, ...(children ? { children } : {}), visible }] : []
  })
}
