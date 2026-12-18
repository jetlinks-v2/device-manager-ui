export interface IotCardEnum { value?: string; text?: string }
export interface IotNetworkCard {
  id?: string; name?: string; iccId?: string; deviceId?: string; deviceName?: string; platformConfigId?: string; platformConfigName?: string
  operatorName?: string; platformType?: IotCardEnum; operatorPlatformType?: IotCardEnum; cardType?: string | IotCardEnum
  totalFlow?: number; usedFlow?: number; residualFlow?: number; activationDate?: number | string; updateTime?: number | string
  cardStateType?: IotCardEnum; cardState?: IotCardEnum; describe?: string; comboType?: IotCardEnum
  poolId?: string; poolAlias?: string; poolName?: string; poolResidualFlow?: number; poolTotalFlow?: number
  syncCardStatus?: IotCardEnum; flowError?: boolean; flowErrorMessage?: string; errorMessage?: string
}
export interface IotCardLocation { id?: string; cardId?: string; iccId?: string; deviceId?: string; deviceName?: string; longitude: number; latitude: number; location?: string; locationTime?: number | string; error?: boolean }
export interface IotCardTrafficPoint { value?: number | string; date?: string; time?: string; [key: string]: unknown }
export interface IotCardTrafficSample { group?: string; data: IotCardTrafficPoint }
export interface IotCardTimeRange { start: number; end: number; type: string }
