import { request } from '@jetlinks-web/core'

type RequestConfig = Record<string, any>

export const queryNetworkConfig = (params: object, config?: RequestConfig) =>
    request.post(`/network/config/_query`, params, config);

/** 查询当前用户可选择的本地网络组件，不返回分页结果。 */
export const queryNetworkConfigList = (params: object = {}, config?: RequestConfig) =>
    request.post(`/network/config/_query/no-paging`, params, config);

export const remove = (id: string) => request.remove(`/network/config/${id}`);

export const shutdown = (id: string) =>
    request.post(`/network/config/${id}/_shutdown`);

export const start = (id: string) =>
    request.post(`/network/config/${id}/_start`);

export const supports = (config?: RequestConfig) =>
    request.get(`/network/config/supports`, undefined, config);

export const query = (data: Record<string, any>, config?: RequestConfig) =>
    request.post(`/network/config/_query`, data, config);

export const providers = () => request.get(`/gateway/device/providers`);

export const resourcesCurrent = (config?: RequestConfig) =>
    request.get(`/network/resources/alive/_current`, undefined, config);

export const resourceClusters = (config?: RequestConfig) =>
    request.get(`/network/resources/clusters`, undefined, config);

export const resourceClustersById = (id: string, config?: RequestConfig) =>
    request.get(`/network/resources/alive/${id}`, undefined, config);

export const allResources = (config?: RequestConfig) =>
    request.get(`/network/resources/alive/_all`, undefined, config);

export const certificates = (data: Record<string, any> = {}, config?: RequestConfig) =>
    request.post(`/network/certificate/_query/no-paging?paging=false`, data, config);

export const save = (data: Record<string, any>) => request.post(`/network/config`, data);

export const update = (data: Record<string, any>) => request.patch(`/network/config`, data);

export const detail = (id: string, config?: RequestConfig) =>
    request.get(`/network/config/${id}`, undefined, config);

/**
 * 获取TCP粘拆包TS资源
 */
export const getTs = (config?: RequestConfig) =>
    request.get('/system/resources/ScriptPayloadParser.d.ts', undefined, config);
