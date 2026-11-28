<script setup lang="ts">
import { computed } from 'vue';
import clickhouseIcon from '@/assets/imgs/metadata/clickhouse.svg';
import dmIcon from '@/assets/imgs/metadata/dm.svg';
import dorisIcon from '@/assets/imgs/metadata/doris.webp';
import genericIcon from '@/assets/imgs/metadata/generic.svg';
import kafkaIcon from '@/assets/imgs/metadata/kafka.svg';
import kingbaseIcon from '@/assets/imgs/metadata/kingbase.svg';
import mongodbIcon from '@/assets/imgs/metadata/mongodb.svg';
import mysqlIcon from '@/assets/imgs/metadata/mysql.svg';
import opensearchIcon from '@/assets/imgs/metadata/opensearch.svg';
import oracleIcon from '@/assets/imgs/metadata/oracle.webp';
import postgresqlIcon from '@/assets/imgs/metadata/postgresql.svg';
import s3Icon from '@/assets/imgs/metadata/s3.svg';

defineOptions({
  name: 'DatasourceTypeIcon'
});

interface Props {
  type?: string;
  size?: number;
  /** 是否显示 OpenMetadata 风格的圆角白底品牌徽章底板 */
  framed?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  type: 'postgresql',
  size: 36,
  framed: true
});

const iconMap: Record<string, string> = {
  postgresql: postgresqlIcon,
  postgres: postgresqlIcon,
  mysql: mysqlIcon,
  oracle: oracleIcon,
  dm: dmIcon,
  dameng: dmIcon,
  doris: dorisIcon,
  kingbase: kingbaseIcon,
  clickhouse: clickhouseIcon,
  opensearch: opensearchIcon,
  elasticsearch: opensearchIcon,
  kafka: kafkaIcon,
  s3: s3Icon,
  minio: s3Icon,
  mongodb: mongodbIcon
};

const iconSrc = computed(() => {
  const key = (props.type || 'postgresql').toLowerCase();
  return iconMap[key] || genericIcon;
});

const boxStyle = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  borderRadius: `${Math.max(5, Math.round(props.size * 0.22))}px`,
  padding: props.framed ? `${Math.max(2, Math.round(props.size * 0.12))}px` : '0px'
}));
</script>

<template>
  <span
    :style="boxStyle"
    class="inline-flex shrink-0 select-none items-center justify-center overflow-hidden"
    :class="framed ? 'border border-slate-200/85 bg-white shadow-2xs dark:border-white/15 dark:bg-white/95' : ''"
  >
    <img :src="iconSrc" :alt="type" class="h-full w-full object-contain" draggable="false" />
  </span>
</template>
