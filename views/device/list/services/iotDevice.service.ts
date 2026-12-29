import { createIotDeviceApiAdapter } from './adapters/iotDeviceApiAdapter'
import type { IotDeviceAdapter } from '../types'

/**
 * 详情、助手和待办抽屉共用请求入口。调用方提供项目与目标，适配器按当前身份执行，
 * 结果由各自的 Hook 校验会话后写入，Service 不缓存“当前设备”或替页面修改工作台。
 * 每次只调用一次对应动作，保留适配器的 this（命令执行会查询命令定义）。
 * 写操作不假定幂等，不自动重试或补偿，业务失败和异常原样交给发起方。
 */
export function createIotDeviceService(adapter: IotDeviceAdapter): IotDeviceAdapter {
  return {
    getWorkbench: async (...args) => adapter.getWorkbench(...args),
    getGroups: async (...args) => adapter.getGroups(...args),
    getGroupDetail: async (...args) => adapter.getGroupDetail(...args),
    notifyGroupOwners: async (...args) => adapter.notifyGroupOwners(...args),
    notifyDeviceOwners: async (...args) => adapter.notifyDeviceOwners(...args),
    getHealthList: async (...args) => adapter.getHealthList(...args),
    getDeviceHealthDiagnosis: async (...args) => adapter.getDeviceHealthDiagnosis(...args),
    copyHealthAdvice: async (...args) => adapter.copyHealthAdvice(...args),
    notifyOwner: async (...args) => adapter.notifyOwner(...args),
    createDevice: async (...args) => adapter.createDevice(...args),
    getDevice: async (...args) => adapter.getDevice(...args),
    listDeviceCommands: async (...args) => adapter.listDeviceCommands(...args),
    executeDeviceCommand: async (...args) => adapter.executeDeviceCommand(...args),
    setDeviceEnabled: async (...args) => adapter.setDeviceEnabled(...args),
    deleteDevice: async (...args) => adapter.deleteDevice(...args),
    runNaturalLanguageFilter: async (...args) => adapter.runNaturalLanguageFilter(...args),
    diagnoseDevice: async (...args) => adapter.diagnoseDevice(...args),
    acceptTodo: async (...args) => adapter.acceptTodo(...args),
    completeTodo: async (...args) => adapter.completeTodo(...args),
    snoozeTodo: async (...args) => adapter.snoozeTodo(...args),
    dismissTodo: async (...args) => adapter.dismissTodo(...args),
    resetProjectData: async (...args) => adapter.resetProjectData(...args),
  }
}

export const iotDeviceService = createIotDeviceService(createIotDeviceApiAdapter())
