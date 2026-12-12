import { request } from '@/service/request';

/** 查询系统监控 · 计算与调度引擎全景总览（含只读数仓计算底座） */
export function fetchMonitorEngineOverview() {
  return request<Api.MonitorEngine.PlatformEngineOverview>({
    url: '/monitor/engine/overview',
    method: 'get'
  });
}

/** 查询平台引擎集群完整管理列表（仅管理员权限） */
export function fetchMonitorEngineList(engineType?: Api.MonitorEngine.EngineType) {
  return request<Api.MonitorEngine.EngineCluster[]>({
    url: '/monitor/engine/list',
    method: 'get',
    params: engineType ? { engineType } : undefined
  });
}

/** 获取业务中心可选引擎集群精简脱敏列表（不含内网地址与凭据） */
export function fetchSelectableEngineClusters(engineType?: Api.MonitorEngine.EngineType) {
  return request<Api.MonitorEngine.SelectableEngineCluster[]>({
    url: '/monitor/engine/selectable',
    method: 'get',
    params: engineType ? { engineType } : undefined
  });
}

/** 新增或更新引擎集群配置（凭据 SM4 加密落库） */
export function fetchSaveMonitorEngine(data: Record<string, any>) {
  return request<Api.MonitorEngine.EngineCluster>({
    url: '/monitor/engine',
    method: 'post',
    data
  });
}

/** 删除引擎集群配置（存在绑定作业时后端返回 400 拦截） */
export function fetchDeleteMonitorEngine(clusterId: CommonType.IdType) {
  return request<void>({
    url: `/monitor/engine/${clusterId}`,
    method: 'delete'
  });
}

/** 测试单个引擎集群连通性并更新健康状态 */
export function fetchTestMonitorEngine(clusterId: CommonType.IdType) {
  return request<Api.MonitorEngine.ClusterTestResult>({
    url: `/monitor/engine/${clusterId}/test`,
    method: 'post'
  });
}

/** 一键批量探活所有启用态引擎集群 */
export function fetchTestAllMonitorEngines() {
  return request<Api.MonitorEngine.ClusterTestResult[]>({
    url: '/monitor/engine/test-all',
    method: 'post'
  });
}

/** 查询同步计算集群（Zeta）运行态监控快照 */
export function fetchMonitorZetaRuntime(clusterId?: CommonType.IdType | null) {
  return request<Api.MonitorEngine.ZetaRuntimeSnapshot>({
    url: '/monitor/engine/zeta/runtime',
    method: 'get',
    params: clusterId ? { clusterId } : undefined
  });
}

/** 查询定时调度集群（DolphinScheduler）元资源清单 */
export function fetchMonitorDsResources(clusterId?: CommonType.IdType | null) {
  return request<Api.MonitorEngine.DsClusterResources>({
    url: '/monitor/engine/ds/resources',
    method: 'get',
    params: clusterId ? { clusterId } : undefined
  });
}
