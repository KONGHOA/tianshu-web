import { addCollection } from '@iconify/vue/offline';
import { offlineAliasNames, offlineIconCollections, offlineIconNames } from 'virtual:offline-iconify';

const offlineIconSet = new Set<string>([...offlineIconNames, ...offlineAliasNames]);
const warnedMissingIcons = new Set<string>();

/** 预注册全部按需打包的离线 Iconify 图标子集（零外网请求） */
export function setupIconifyOffline() {
  for (const collection of offlineIconCollections) {
    addCollection(collection);
  }
}

/** 判断图标名是否已收录于离线图标库（含历史兼容别名） */
export function hasOfflineIcon(icon?: string): boolean {
  return Boolean(icon && offlineIconSet.has(icon));
}

/** 开发态对未收录的离线图标输出一次性告警，便于补入 offline-icons.manifest.json */
export function warnMissingOfflineIcon(icon: string) {
  if (!import.meta.env.DEV || warnedMissingIcons.has(icon)) return;
  warnedMissingIcons.add(icon);
  // eslint-disable-next-line no-console
  console.warn(
    `[iconify-offline] 未在离线图标包中找到 "${icon}"，已回退默认图标；若为动态菜单图标请补入 src/plugins/offline-icons.manifest.json`
  );
}

/** 供菜单管理等离线图标选择器使用的全量规范图标清单（不含已废弃别名） */
export const OFFLINE_ICON_NAMES: readonly string[] = offlineIconNames;
