<script setup lang="ts">
import { type Component, computed } from 'vue';
import IconCarbonDataBase from '~icons/carbon/data-base';
import IconDeviconElasticsearch from '~icons/devicon/elasticsearch';
import IconDeviconMicrosoftsqlserver from '~icons/devicon/microsoftsqlserver';
import IconDeviconMongodb from '~icons/devicon/mongodb';
import IconDeviconRedis from '~icons/devicon/redis';
import IconDeviconSqlite from '~icons/devicon/sqlite';
import IconDeviconPlainMysql from '~icons/devicon-plain/mysql';
import IconDeviconPlainPostgresql from '~icons/devicon-plain/postgresql';
import IconLogosAwsS3 from '~icons/logos/aws-s3';
import IconLogosPresto from '~icons/logos/presto';
import IconSimpleIconsApachedoris from '~icons/simple-icons/apachedoris';
import IconSimpleIconsApachehive from '~icons/simple-icons/apachehive';
import IconSimpleIconsApachekafka from '~icons/simple-icons/apachekafka';
import IconSimpleIconsClickhouse from '~icons/simple-icons/clickhouse';
import IconSimpleIconsMariadb from '~icons/simple-icons/mariadb';
import IconSimpleIconsMinio from '~icons/simple-icons/minio';
import IconSimpleIconsOpensearch from '~icons/simple-icons/opensearch';
import IconSimpleIconsOracle from '~icons/simple-icons/oracle';
import IconSimpleIconsTidb from '~icons/simple-icons/tidb';
import IconSimpleIconsTrino from '~icons/simple-icons/trino';
import dmIcon from '@/assets/imgs/metadata/dm.svg';
import kingbaseIcon from '@/assets/imgs/metadata/kingbase.svg';

defineOptions({
  name: 'DatasourceTypeIcon'
});

interface Props {
  type?: string;
  size?: number;
  /**
   * 是否显示圆角底板；未传时按尺寸自适应：
   * - 小尺寸 (< 28px：对象树 / 标签页 / 下拉项 / 检索卡片) 默认透明无底框直出，杜绝白底小贴纸感；
   * - 大尺寸 (>= 28px：数据源管理卡片 / 向导头) 默认呈现浅透玻璃底板，兼顾浅/深双主题层次。
   */
  framed?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  type: 'postgresql',
  size: 36,
  framed: undefined
});

interface VectorBrandEntry {
  component: Component;
  colorClass?: string;
}

/** 100% 本地离线 MIT / CC0 官方数据库矢量标（按浅/深主题自动保证高对比度） */
const VECTOR_BRAND_MAP: Record<string, VectorBrandEntry> = {
  postgresql: { component: IconDeviconPlainPostgresql, colorClass: 'text-[#336791] dark:text-[#60a5fa]' },
  postgres: { component: IconDeviconPlainPostgresql, colorClass: 'text-[#336791] dark:text-[#60a5fa]' },
  pgsql: { component: IconDeviconPlainPostgresql, colorClass: 'text-[#336791] dark:text-[#60a5fa]' },
  mysql: { component: IconDeviconPlainMysql, colorClass: 'text-[#00758f] dark:text-[#7dd3fc]' },
  mariadb: { component: IconSimpleIconsMariadb, colorClass: 'text-[#003545] dark:text-[#7dd3fc]' },
  oracle: { component: IconSimpleIconsOracle, colorClass: 'text-[#e51919] dark:text-[#f87171]' },
  doris: { component: IconSimpleIconsApachedoris, colorClass: 'text-[#0891b2] dark:text-[#2dd4bf]' },
  apachedoris: { component: IconSimpleIconsApachedoris, colorClass: 'text-[#0891b2] dark:text-[#2dd4bf]' },
  clickhouse: { component: IconSimpleIconsClickhouse, colorClass: 'text-[#d97706] dark:text-[#facc15]' },
  mongodb: { component: IconDeviconMongodb },
  mongo: { component: IconDeviconMongodb },
  kafka: { component: IconSimpleIconsApachekafka, colorClass: 'text-slate-700 dark:text-slate-200' },
  apachekafka: { component: IconSimpleIconsApachekafka, colorClass: 'text-slate-700 dark:text-slate-200' },
  elasticsearch: { component: IconDeviconElasticsearch },
  es: { component: IconDeviconElasticsearch },
  opensearch: { component: IconSimpleIconsOpensearch, colorClass: 'text-[#005eb8] dark:text-[#38bdf8]' },
  s3: { component: IconLogosAwsS3 },
  'aws-s3': { component: IconLogosAwsS3 },
  minio: { component: IconSimpleIconsMinio, colorClass: 'text-[#c72e49] dark:text-[#fb7185]' },
  redis: { component: IconDeviconRedis },
  sqlite: { component: IconDeviconSqlite },
  sqlserver: { component: IconDeviconMicrosoftsqlserver },
  mssql: { component: IconDeviconMicrosoftsqlserver },
  tidb: { component: IconSimpleIconsTidb, colorClass: 'text-[#e30c34] dark:text-[#fb7185]' },
  hive: { component: IconSimpleIconsApachehive, colorClass: 'text-[#d97706] dark:text-[#fbbf24]' },
  presto: { component: IconLogosPresto },
  trino: { component: IconSimpleIconsTrino, colorClass: 'text-[#dd00a1] dark:text-[#f472b6]' }
};

const DOMESTIC_SVG_MAP: Record<string, string> = {
  dm: dmIcon,
  dameng: dmIcon,
  dm8: dmIcon,
  kingbase: kingbaseIcon,
  kingbasees: kingbaseIcon
};

const normalizedKey = computed(() => (props.type || 'postgresql').trim().toLowerCase());

const vectorEntry = computed<VectorBrandEntry | null>(() => VECTOR_BRAND_MAP[normalizedKey.value] ?? null);

const domesticSvgSrc = computed<string | null>(() => DOMESTIC_SVG_MAP[normalizedKey.value] ?? null);

const showFrame = computed(() => (props.framed !== undefined ? props.framed : props.size >= 28));

const boxStyle = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  borderRadius: showFrame.value ? `${Math.max(6, Math.round(props.size * 0.24))}px` : '0px',
  padding: showFrame.value ? `${Math.max(4, Math.round(props.size * 0.16))}px` : '0px'
}));
</script>

<template>
  <span
    :style="boxStyle"
    class="inline-flex shrink-0 select-none items-center justify-center overflow-hidden"
    :class="
      showFrame ? 'border border-slate-200/80 bg-slate-50/90 shadow-2xs dark:border-white/10 dark:bg-white/[0.06]' : ''
    "
  >
    <component
      :is="vectorEntry.component"
      v-if="vectorEntry"
      class="h-full w-full shrink-0"
      :class="vectorEntry.colorClass"
    />
    <img
      v-else-if="domesticSvgSrc"
      :src="domesticSvgSrc"
      :alt="type"
      class="h-full w-full object-contain"
      draggable="false"
    />
    <!-- OceanBase 透明矢量标 -->
    <svg
      v-else-if="normalizedKey === 'oceanbase' || normalizedKey === 'oceanbase_oracle'"
      viewBox="0 0 24 24"
      fill="none"
      class="h-full w-full shrink-0 text-[#0284c7] dark:text-[#38bdf8]"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.2" stroke="currentColor" stroke-width="2.6" />
      <path
        d="M5.5 13.5C8 11.2 10.5 11.2 12.2 12.6C14 14 16.5 14 18.8 11.4"
        stroke="currentColor"
        stroke-width="2.1"
        stroke-linecap="round"
      />
    </svg>
    <!-- 高斯 GaussDB / openGauss 透明矢量标 -->
    <svg
      v-else-if="normalizedKey === 'gaussdb' || normalizedKey === 'opengauss'"
      viewBox="0 0 24 24"
      fill="none"
      class="h-full w-full shrink-0 text-[#0d9488] dark:text-[#2dd4bf]"
      aria-hidden="true"
    >
      <polygon
        points="12,2.8 20.2,7.5 20.2,16.5 12,21.2 3.8,16.5 3.8,7.5"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linejoin="round"
      />
      <path d="M12 7.5L16.2 10V14.5L12 17L7.8 14.5V10L12 7.5Z" fill="currentColor" opacity="0.88" />
    </svg>
    <IconCarbonDataBase v-else class="h-full w-full shrink-0 text-slate-500 dark:text-slate-400" />
  </span>
</template>
