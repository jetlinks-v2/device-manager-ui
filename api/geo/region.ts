import { request } from '@jetlinks-web/core';
import { ConcurrencyControl } from '@jetlinks-web-core/utils/concurrency-control';

// 获取全部地区(树结构)
export const getRegionTree = (data?: any): Promise<any> => request.post(`/area/_all/tree`, data);

// 校验名称是否存在
export const validateName = (name: string, id?: string): Promise<any> => request.get(`/area/name/_validate?name=${name}${id ? `&id=${id}` : ''}`);

//校验行政区划代码是否存在
export const validateCode = (code: string, id?: string): Promise<any> => request.get(`/area/code/_validate?code=${code}${id ? `&id=${id}` : ''}`);

// 删除
export const delRegion = (id: string): Promise<any> => request.remove(`/area/${id}`);

// 保存
export const saveRegion = (data: any): Promise<any> => request.post(`/area`, data);

// 更新
export const updateRegion = (data: any): Promise<any> => request.patch(`/area`, data);

// 获取全部内置地区(树结构)
export const getBuiltinRegionTree = (data: any): Promise<any> => request.post(`/area/builtin/_all/tree`, data);

export const initializeBuiltinRegions = (): Promise<any> => request.post('/area/builtin/_initialize', {}, { hiddenError: true });

export const getBuiltinGeography = (code: string, signal?: AbortSignal): Promise<{ success: boolean; result: unknown; status?: number }> =>
  request.get(`/area/builtin/${encodeURIComponent(code)}/geojson`, {}, { hiddenError: true, signal });

//获取指定树节点的父节点树(包含本身)
export const getParentRegionTree = (idList: any[]): Promise<any> => request.post(`/area/parent/tree`, idList);

//获取指定树节点的子节点树(包含本身)
export const getRegion = (data: any, signal?: AbortSignal): Promise<any> => request.post(`/area/_query/no-paging`, data, signal ? { signal, hiddenError: true } : undefined);

/** Directory reads exclude geometry and business configuration; detail/edit reads use the original entity endpoint. */
export const getRegionList = (data: Record<string, unknown>): Promise<any> => getRegion({
  ...data, includes: ['id', 'parentId', 'name', 'fullName', 'i18nMessages', 'code', 'sortIndex', 'level'],
});
export const getRegionDetail = (id: string): Promise<any> => request.get(`/area/${encodeURIComponent(id)}`);

export async function updateRegionOrder(rows: { id: string; parentId: string; sortIndex: number }[]) {
  const control = new ConcurrencyControl();
  const results = await Promise.allSettled(rows.map(row => control.add<{ success: boolean }>(() => request.put(`/area/${encodeURIComponent(row.id)}`, row))));
  const failed = results.find(result => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
  return { success: results.every(result => result.status === 'fulfilled' && result.value.success) };
}
