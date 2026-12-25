import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { getIcons } from '@iconify/utils';
import type { IconifyJSON } from '@iconify/types';
import type { PluginOption } from 'vite';

const VIRTUAL_ID = 'virtual:offline-iconify';
const RESOLVED_VIRTUAL_ID = `\0${VIRTUAL_ID}`;
const MANIFEST_REL_PATH = 'src/plugins/offline-icons.manifest.json';
const CACHE_REL_PATH = 'node_modules/.cache/tianshu-offline-iconify.json';
const SINGLE_ICON_WARN_BYTES = 15 * 1024;
const ICON_CANDIDATE_RE = /(?:['"`]|=)([a-z][a-z0-9-]*):([a-z0-9][a-z0-9-]*)/g;

interface OfflineIconsManifest {
  menuIcons?: string[];
  extraCuratedIcons?: string[];
  aliases?: Record<string, string>;
}

interface OfflineIconsCache {
  hash: string;
  warnings: string[];
  code: string;
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walkSourceFiles(full, out);
    } else if (entry.name.endsWith('.vue') || entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

function splitIconName(icon: string): [string, string] | null {
  const idx = icon.indexOf(':');
  if (idx <= 0 || idx === icon.length - 1) return null;
  return [icon.slice(0, idx), icon.slice(idx + 1)];
}

function loadPrefixJson(jsonDir: string, prefix: string, cache: Map<string, IconifyJSON>): IconifyJSON | null {
  const hit = cache.get(prefix);
  if (hit) return hit;
  const fp = path.join(jsonDir, `${prefix}.json`);
  if (!fs.existsSync(fp)) return null;
  const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as IconifyJSON;
  cache.set(prefix, parsed);
  return parsed;
}

function iconExistsInCollection(raw: IconifyJSON, name: string): boolean {
  return Boolean(raw.icons?.[name] || raw.aliases?.[name]);
}

function buildOfflineIconModule(rootDir: string): { code: string; warnings: string[]; hash: string } {
  const jsonDir = path.join(rootDir, 'node_modules/@iconify/json/json');
  const iconifyPkgPath = path.join(rootDir, 'node_modules/@iconify/json/package.json');
  const manifestPath = path.join(rootDir, MANIFEST_REL_PATH);
  const cachePath = path.join(rootDir, CACHE_REL_PATH);

  if (!fs.existsSync(jsonDir)) {
    throw new Error(`[iconify-offline] 缺少本地 @iconify/json 依赖目录: ${jsonDir}`);
  }
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`[iconify-offline] 缺少离线图标清单文件: ${MANIFEST_REL_PATH}`);
  }

  const knownPrefixes = new Set(
    fs
      .readdirSync(jsonDir)
      .filter(file => file.endsWith('.json'))
      .map(file => file.slice(0, -5))
  );

  const manifestRaw = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(manifestRaw) as OfflineIconsManifest;

  // 自动静态扫描前端源码与 .env 中所有候选 prefix:name
  const scannedCandidates = new Set<string>();
  const scanTargets = [...walkSourceFiles(path.join(rootDir, 'src')), path.join(rootDir, '.env')];
  for (const file of scanTargets) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(ICON_CANDIDATE_RE)) {
      const prefix = match[1];
      const name = match[2];
      if (knownPrefixes.has(prefix)) {
        scannedCandidates.add(`${prefix}:${name}`);
      }
    }
  }

  const iconifyVersion = fs.existsSync(iconifyPkgPath)
    ? ((JSON.parse(fs.readFileSync(iconifyPkgPath, 'utf8')) as { version?: string }).version ?? 'unknown')
    : 'unknown';

  const hash = crypto
    .createHash('sha256')
    .update('v1\n')
    .update(iconifyVersion)
    .update('\n')
    .update(manifestRaw)
    .update('\n')
    .update(Array.from(scannedCandidates).sort().join('\n'))
    .digest('hex');

  if (fs.existsSync(cachePath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as OfflineIconsCache;
      if (cached.hash === hash && typeof cached.code === 'string') {
        return { code: cached.code, warnings: Array.isArray(cached.warnings) ? cached.warnings : [], hash };
      }
    } catch {
      // 忽略损坏缓存，重新构建
    }
  }

  const rawCollectionCache = new Map<string, IconifyJSON>();
  const explicitIcons = [...(manifest.menuIcons ?? []), ...(manifest.extraCuratedIcons ?? [])];
  const aliases = manifest.aliases ?? {};

  // 强校验 manifest 显式声明及别名目标必须真实存在于 @iconify/json
  const invalidExplicit: string[] = [];
  const requiredNamesByPrefix = new Map<string, Set<string>>();
  const canonicalNames = new Set<string>();

  const registerIcon = (fullName: string, strict: boolean) => {
    const parts = splitIconName(fullName);
    if (!parts) {
      if (strict) invalidExplicit.push(fullName);
      return;
    }
    const [prefix, name] = parts;
    const raw = loadPrefixJson(jsonDir, prefix, rawCollectionCache);
    if (!raw || !iconExistsInCollection(raw, name)) {
      if (strict) invalidExplicit.push(fullName);
      return;
    }
    let bucket = requiredNamesByPrefix.get(prefix);
    if (!bucket) {
      bucket = new Set<string>();
      requiredNamesByPrefix.set(prefix, bucket);
    }
    bucket.add(name);
    canonicalNames.add(fullName);
  };

  for (const icon of explicitIcons) {
    registerIcon(icon, true);
  }
  for (const target of Object.values(aliases)) {
    registerIcon(target, true);
  }
  if (invalidExplicit.length > 0) {
    throw new Error(
      `[iconify-offline] ${MANIFEST_REL_PATH} 包含 @iconify/json 中不存在的图标: ${invalidExplicit.join(', ')}`
    );
  }

  for (const candidate of scannedCandidates) {
    registerIcon(candidate, false);
  }

  // 逐图标集按需抽取最小子集
  const subsetMap = new Map<string, IconifyJSON>();
  const warnings: string[] = [];

  for (const prefix of Array.from(requiredNamesByPrefix.keys()).sort()) {
    const raw = rawCollectionCache.get(prefix)!;
    const names = Array.from(requiredNamesByPrefix.get(prefix)!).sort();
    const subset = getIcons(raw, names, true);
    if (!subset) continue;

    for (const [iconName, iconBody] of Object.entries(subset.icons)) {
      const byteSize = Buffer.byteLength(JSON.stringify(iconBody), 'utf8');
      if (byteSize > SINGLE_ICON_WARN_BYTES) {
        warnings.push(
          `[iconify-offline] 单图标 "${prefix}:${iconName}" 原始体积 ${(byteSize / 1024).toFixed(1)} KB 超过 15 KB 阈值，建议替换为轻量图标`
        );
      }
    }
    subsetMap.set(prefix, subset);
  }

  // 注入兼容别名（如 carbon:data-storage-pool -> carbon:storage-pool）
  const aliasNames: string[] = [];
  for (const [aliasFull, targetFull] of Object.entries(aliases)) {
    const aliasParts = splitIconName(aliasFull);
    const targetParts = splitIconName(targetFull);
    if (!aliasParts || !targetParts) continue;
    const [aliasPrefix, aliasName] = aliasParts;
    const [targetPrefix, targetName] = targetParts;
    const targetSubset = subsetMap.get(targetPrefix);
    if (!targetSubset) continue;

    if (aliasPrefix === targetPrefix) {
      targetSubset.aliases = targetSubset.aliases ?? {};
      targetSubset.aliases[aliasName] = { parent: targetName };
    } else {
      const targetBody = targetSubset.icons[targetName];
      if (!targetBody) continue;
      let aliasSubset = subsetMap.get(aliasPrefix);
      if (!aliasSubset) {
        aliasSubset = {
          prefix: aliasPrefix,
          icons: {},
          ...(targetSubset.width ? { width: targetSubset.width } : {}),
          ...(targetSubset.height ? { height: targetSubset.height } : {})
        };
        subsetMap.set(aliasPrefix, aliasSubset);
      }
      aliasSubset.icons[aliasName] = targetBody;
    }
    aliasNames.push(aliasFull);
  }

  const collections = Array.from(subsetMap.values());
  const sortedNames = Array.from(canonicalNames).sort();
  const sortedAliases = aliasNames.sort();

  const code = [
    `export const offlineIconCollections = JSON.parse(${JSON.stringify(JSON.stringify(collections))});`,
    `export const offlineIconNames = JSON.parse(${JSON.stringify(JSON.stringify(sortedNames))});`,
    `export const offlineAliasNames = JSON.parse(${JSON.stringify(JSON.stringify(sortedAliases))});`,
    ''
  ].join('\n');

  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const cachePayload: OfflineIconsCache = { hash, warnings, code };
    fs.writeFileSync(cachePath, JSON.stringify(cachePayload), 'utf8');
  } catch {
    // 缓存写入失败不阻断构建
  }

  return { code, warnings, hash };
}

export function setupIconifyOfflinePlugin(): PluginOption {
  const rootDir = process.cwd();
  const srcRoot = path.resolve(rootDir, 'src');
  const manifestPath = path.resolve(rootDir, MANIFEST_REL_PATH);
  let lastBuiltHash = '';

  return {
    name: 'tianshu-iconify-offline',
    enforce: 'pre',
    resolveId(id) {
      if (id === VIRTUAL_ID) {
        return RESOLVED_VIRTUAL_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      const { code, warnings, hash } = buildOfflineIconModule(rootDir);
      lastBuiltHash = hash;
      for (const msg of warnings) {
        this.warn(msg);
      }
      return code;
    },
    configureServer(server) {
      server.watcher.add(manifestPath);
      let refreshTimer: ReturnType<typeof setTimeout> | null = null;
      const triggerReloadIfChanged = (force: boolean) => {
        if (refreshTimer) clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          try {
            if (!force) {
              const { hash } = buildOfflineIconModule(rootDir);
              if (hash === lastBuiltHash) return;
            }
            const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
            if (mod) {
              server.moduleGraph.invalidateModule(mod);
            }
            server.ws.send({ type: 'full-reload' });
          } catch (err) {
            // 防止 git checkout / 批量保存瞬态缺文件在异步定时器内未捕获异常直接打崩 Vite 开发进程
            const msg = err instanceof Error ? err.message : String(err);
            server.config.logger.warn(`[iconify-offline] 跳过瞬态热重载异常: ${msg}`);
          }
        }, 120);
      };

      server.watcher.on('change', changedFile => {
        const resolved = path.resolve(changedFile);
        if (resolved === manifestPath) {
          triggerReloadIfChanged(true);
          return;
        }
        if (
          resolved.startsWith(srcRoot) &&
          (resolved.endsWith('.vue') || resolved.endsWith('.ts') || resolved.endsWith('.tsx'))
        ) {
          triggerReloadIfChanged(false);
        }
      });
    }
  };
}
