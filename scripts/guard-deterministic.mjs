import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

/**
 * 天枢前端确定性业务红线守卫（零外部依赖，接入 pre-commit 与 CI）
 *
 * 1. 禁止在 <style scoped> 中新增 :global(.dark)（存量白名单只减不增）；
 * 2. 禁止面向用户的 UI 文案暴露 GA/DSJ / GADSJ 标准编号（标准文档示例白名单除外）；
 * 3. 禁止新增 v-html（存量白名单只减不增）；
 * 4. 禁止在 src/typings/api/*.api.d.ts 中新增 *Id: number 雪花精度风险字段；
 * 5. 双仓同目录存在时，自动校验全部 hasAuth('a:b:c') 权限码存在于后端 PostgreSQL 菜单 SQL；
 * 6. 禁止在线引入 @iconify/vue（仅允许 @iconify/vue/offline）及公网 Iconify 域名；
 * 7. 校验离线图标清单（offline-icons.manifest.json）合法性，并在双仓同目录时核对后端菜单 SQL 图标全覆盖。
 */

const rootDir = process.cwd();
const srcDir = path.join(rootDir, 'src');

/** 存量 :global(.dark) 白名单上限（只减不增，改完即删） */
const LEGACY_SCOPED_GLOBAL_DARK_LIMITS = {
  'src/views/governance/reconcile/index.vue': 13,
  'src/views/integration/components/int-create-scene-modal.vue': 5,
  'src/views/integration/components/int-pipeline-badge.vue': 2,
  'src/views/integration/jobs/index.vue': 16,
  'src/views/metadata/components/step-test-panel.vue': 1,
  'src/views/metadata/datasource/index.vue': 9,
  'src/views/metadata/datasource/modules/category-tree-panel.vue': 1,
  'src/views/monitor/engine/index.vue': 12,
  'src/views/service/exchange/index.vue': 1,
  'src/views/service/monitor/index.vue': 1
};

/** 存量 v-html 白名单上限（只减不增） */
const LEGACY_V_HTML_LIMITS = {
  'src/views/integration/canvas/index.vue': 2,
  'src/views/system/user/modules/user-import-modal.vue': 1
};

/** 仅允许在标准文档管理示例/占位提示中出现标准编号格式 */
const GA_STD_EXAMPLE_ALLOWLIST = new Set([
  'src/views/governance/standard/components/document-drawer.vue',
  'src/views/governance/standard/modules/logical-model-panel.vue',
  'src/views/standard/components/document-panel.vue'
]);

/** 存量非雪花整型 ID 白名单（外部调度器 int 主键） */
const LEGACY_NUMBER_ID_ALLOWLIST = new Set(['src/typings/api/integration.api.d.ts:dsScheduleId']);

function walkFiles(dir, extensions, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walkFiles(full, extensions, out);
    } else if (extensions.some(ext => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function toRel(fullPath) {
  return path.relative(rootDir, fullPath).replaceAll('\\', '/');
}

const errors = [];
const vueAndTsFiles = walkFiles(srcDir, ['.vue', '.ts', '.tsx']);

for (const file of vueAndTsFiles) {
  const rel = toRel(file);
  const content = fs.readFileSync(file, 'utf8');

  if (rel.endsWith('.vue')) {
    // 1. <style scoped> 中 :global(.dark) 检查
    const scopedBlocks = [...content.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gi)];
    let scopedGlobalDarkCount = 0;
    for (const block of scopedBlocks) {
      scopedGlobalDarkCount += (block[1].match(/:global\(\.dark\)/g) || []).length;
    }
    const maxAllowedDark = LEGACY_SCOPED_GLOBAL_DARK_LIMITS[rel] ?? 0;
    if (scopedGlobalDarkCount > maxAllowedDark) {
      errors.push(
        `[scoped-dark] ${rel} 检测到 ${scopedGlobalDarkCount} 处 <style scoped> 内 :global(.dark)（允许上限 ${maxAllowedDark}）；请改用 .root.is-dark 或 UnoCSS dark:*`
      );
    }

    // 2. v-html 检查
    const vHtmlCount = (content.match(/\bv-html\s*=/g) || []).length;
    const maxAllowedVHtml = LEGACY_V_HTML_LIMITS[rel] ?? 0;
    if (vHtmlCount > maxAllowedVHtml) {
      errors.push(`[xss-v-html] ${rel} 新增了未审批的 v-html（检测到 ${vHtmlCount}，上限 ${maxAllowedVHtml}）`);
    }
  }

  // 3. 面向用户 UI 文案不得暴露 GA/DSJ 标准编号（排除注释与标准文档示例白名单）
  if (rel.startsWith('src/views/') || rel.startsWith('src/locales/')) {
    if (!GA_STD_EXAMPLE_ALLOWLIST.has(rel)) {
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (
          trimmed.startsWith('//') ||
          trimmed.startsWith('*') ||
          trimmed.startsWith('<!--') ||
          trimmed.startsWith('/*')
        ) {
          return;
        }
        if (/\bGA\/DSJ\s*\d+|\bGADSJ\s*\d+/i.test(line)) {
          errors.push(`[ui-copy-std-code] ${rel}:${idx + 1} 界面文案禁止直接暴露公安标准编号: ${trimmed}`);
        }
      });
    }
  }

  // 4. API 类型声明雪花 ID 精度守卫
  if (rel.startsWith('src/typings/api/') && rel.endsWith('.api.d.ts')) {
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const match = line.match(/^\s*([a-zA-Z0-9_]*Id)\??\s*:\s*number(?:\s*\|\s*null)?\s*;/);
      if (match) {
        const key = `${rel}:${match[1]}`;
        if (!LEGACY_NUMBER_ID_ALLOWLIST.has(key)) {
          errors.push(
            `[snowflake-id] ${rel}:${idx + 1} 主键/外键字段 "${match[1]}" 禁止声明为 number，请改为 CommonType.IdType`
          );
        }
      }
    });
  }

  // 6. 禁止在线引入 @iconify/vue 或外网 Iconify 域名（确保纯内网零外网请求）
  if (/\bfrom\s+['"]@iconify\/vue['"]/.test(content)) {
    errors.push(`[no-online-iconify] ${rel} 禁止导入在线版 "@iconify/vue"，请改用离线版 "@iconify/vue/offline"`);
  }
  if (/api\.iconify\.design|api\.simplesvg\.com|api\.unisvg\.com|icones\.js\.org/i.test(content)) {
    errors.push(`[no-online-iconify] ${rel} 禁止包含公网 Iconify/icones 外链域名`);
  }
}

// 5. 跨仓死权限码校验（当同级存在 ../tianshu-server/script/sql 时自动触发）
const serverSqlRoot = path.resolve(rootDir, '../tianshu-server/script/sql');
const serverSqlDirs = [path.join(serverSqlRoot, 'postgres'), path.join(serverSqlRoot, 'update/postgres')];
if (fs.existsSync(serverSqlRoot)) {
  const sqlPerms = new Set();
  for (const dir of serverSqlDirs) {
    for (const sqlFile of walkFiles(dir, ['.sql'])) {
      const sql = fs.readFileSync(sqlFile, 'utf8');
      for (const m of sql.matchAll(/'([a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*){2,})'/g)) {
        sqlPerms.add(m[1]);
      }
    }
  }

  if (sqlPerms.size > 0) {
    for (const file of vueAndTsFiles) {
      const rel = toRel(file);
      const content = fs.readFileSync(file, 'utf8');
      for (const m of content.matchAll(/hasAuth\(\s*['"]([a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*){2,})['"]\s*\)/g)) {
        const perm = m[1];
        if (!sqlPerms.has(perm)) {
          errors.push(`[dead-perm] ${rel} 使用了菜单 SQL 中不存在的权限码: "${perm}"`);
        }
      }
    }
  }
}

// 7. 离线图标清单合法性与跨仓菜单 SQL 图标同步校验
const manifestPath = path.join(rootDir, 'src/plugins/offline-icons.manifest.json');
const iconifyJsonDir = path.join(rootDir, 'node_modules/@iconify/json/json');
if (!fs.existsSync(manifestPath)) {
  errors.push('[offline-icon-sync] 缺少 src/plugins/offline-icons.manifest.json');
} else if (fs.existsSync(iconifyJsonDir)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const knownPrefixes = new Set(
    fs
      .readdirSync(iconifyJsonDir)
      .filter(file => file.endsWith('.json'))
      .map(file => file.slice(0, -5))
  );
  const prefixCache = new Map();
  const isRealIconifyIcon = iconName => {
    const idx = iconName.indexOf(':');
    if (idx <= 0 || idx === iconName.length - 1) return false;
    const prefix = iconName.slice(0, idx);
    const name = iconName.slice(idx + 1);
    if (!knownPrefixes.has(prefix)) return false;
    let data = prefixCache.get(prefix);
    if (!data) {
      data = JSON.parse(fs.readFileSync(path.join(iconifyJsonDir, `${prefix}.json`), 'utf8'));
      prefixCache.set(prefix, data);
    }
    return Boolean(data.icons?.[name] || data.aliases?.[name]);
  };

  const manifestCovered = new Set([
    ...(manifest.menuIcons ?? []),
    ...(manifest.extraCuratedIcons ?? []),
    ...Object.keys(manifest.aliases ?? {})
  ]);

  for (const icon of [
    ...(manifest.menuIcons ?? []),
    ...(manifest.extraCuratedIcons ?? []),
    ...Object.values(manifest.aliases ?? {})
  ]) {
    if (!isRealIconifyIcon(icon)) {
      errors.push(`[offline-icon-sync] offline-icons.manifest.json 包含无效图标（@iconify/json 中不存在）: "${icon}"`);
    }
  }

  if (fs.existsSync(serverSqlRoot)) {
    const sqlIcons = new Set();
    for (const dir of serverSqlDirs) {
      for (const sqlFile of walkFiles(dir, ['.sql'])) {
        const sql = fs.readFileSync(sqlFile, 'utf8');
        for (const m of sql.matchAll(/'([a-z][a-z0-9-]*:[a-z0-9][a-z0-9-]*)'/g)) {
          if (isRealIconifyIcon(m[1])) {
            sqlIcons.add(m[1]);
          }
        }
      }
    }
    for (const icon of sqlIcons) {
      if (!manifestCovered.has(icon)) {
        errors.push(`[offline-icon-sync] 后端菜单 SQL 使用了未纳入 offline-icons.manifest.json 的图标: "${icon}"`);
      }
    }
  }
}

if (errors.length > 0) {
  process.stderr.write(`确定性业务守卫校验失败（共 ${errors.length} 项）:\n`);
  for (const err of errors) {
    process.stderr.write(`  - ${err}\n`);
  }
  process.exit(1);
}

process.stdout.write(`确定性业务守卫校验通过（扫描 ${vueAndTsFiles.length} 个源码文件，0 违规）\n`);
