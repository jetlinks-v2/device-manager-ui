import { request } from '@jetlinks-web/core';
import { ConcurrencyControl } from '@jetlinks-web-core/utils/concurrency-control';
import { postRuntimeNdJson } from '@jetlinks-web-core/utils/ndjson-precision';
import { bufferTime, type Subscription } from 'rxjs';

export interface RegionStatus { value: 'enabled' | 'disabled'; text: string }
export interface RegionDirectoryRow { id: string; parentId?: string; name: string; fullName?: string; state?: RegionStatus; code?: string; level: number; sortIndex?: number; i18nMessages?: Record<string, Record<string, string>> }
const directoryFields = ['id', 'parentId', 'name', 'state', 'fullName', 'i18nMessages', 'code', 'sortIndex', 'level'];

/** Reuse the original no-paging endpoint and platform auth/cancellation; batch transport rows before updating the tree. */
export function streamRegionList(data: Record<string, unknown>, onBatch: (rows: RegionDirectoryRow[]) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let subscription: Subscription | undefined;
    let finished = false;
    const finish = (error?: unknown) => {
      if (finished) return;
      finished = true;
      signal.removeEventListener('abort', abort); subscription?.unsubscribe();
      if (error) reject(error); else resolve();
    };
    const abort = () => finish(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    subscription = postRuntimeNdJson<RegionDirectoryRow>('/area/_query/no-paging', { ...data, paging: false, includes: directoryFields })
      .pipe(bufferTime(50, undefined, 128)).subscribe({
        next: rows => {
          if (finished || signal.aborted || !rows.length) return;
          if (rows.some(row => !row || typeof row.id !== 'string' || typeof row.name !== 'string' || typeof row.level !== 'number'))
            return finish(new Error('Invalid region directory row'));
          try { onBatch(rows); } catch (error) { finish(error); }
        }, error: finish, complete: () => finish(),
      });
    if (finished) subscription.unsubscribe();
  });
}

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

export interface BuiltinRegion {
  id: string
  name: string
  fullName?: string
  code: string
  level: number
  leaf: boolean
}

export const getBuiltinOptions = (params: { parentId?: string; keyword?: string; pageIndex: number }, signal: AbortSignal):
  Promise<{ success: boolean; status?: number; result: BuiltinRegion[] }> =>
  request.get('/area/builtin/_options', params, { signal, hiddenError: true })

export const importBuiltinRegion = (data: Record<string, unknown>, recursive: boolean):
  Promise<{ success: boolean; status: number }> =>
  request.patch(`/area/builtin/_import?recursive=${recursive}`, data, { hiddenError: true })

export const initializeBuiltinRegions = (): Promise<any> => request.post('/area/builtin/_initialize', {}, { hiddenError: true, timeout: 5 * 60 * 1000 });

export const getBuiltinGeography = (code: string, signal?: AbortSignal): Promise<{ success: boolean; result: unknown; status?: number }> =>
  request.get(`/area/builtin/${encodeURIComponent(code)}/geojson`, {}, { hiddenError: true, signal });

//获取指定树节点的父节点树(包含本身)
export const getParentRegionTree = (idList: any[]): Promise<any> => request.post(`/area/parent/tree`, idList);

//获取指定树节点的子节点树(包含本身)
export const getRegion = (data: any, signal?: AbortSignal): Promise<any> => request.post(`/area/_query/no-paging`, data, signal ? { signal, hiddenError: true } : undefined);

/** Directory reads exclude geometry and business configuration; detail/edit reads use the original entity endpoint. */
export const getRegionList = (data: Record<string, unknown>): Promise<any> => getRegion({
  ...data, includes: directoryFields,
});
export const getRegionDetail = (id: string): Promise<any> => request.get(`/area/${encodeURIComponent(id)}`);

export async function updateRegionOrder(rows: { id: string; parentId: string; sortIndex: number }[]) {
  const control = new ConcurrencyControl();
  const results = await Promise.allSettled(rows.map(row => control.add<{ success: boolean }>(() => request.put(`/area/${encodeURIComponent(row.id)}`, row))));
  const failed = results.find(result => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
  return { success: results.every(result => result.status === 'fulfilled' && result.value.success) };
}
