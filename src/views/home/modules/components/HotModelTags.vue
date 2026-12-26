<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';

defineOptions({
  name: 'HotModelTags'
});

const props = defineProps<{
  items: Api.HomeDashboard.HotServiceItem[];
}>();

const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const lightPalette = [
  '#1D4ED8',
  '#0891B2',
  '#4F46E5',
  '#059669',
  '#D97706',
  '#DB2777',
  '#7C3AED',
  '#0284C7',
  '#0D9488',
  '#DC2626'
];
const darkPalette = [
  '#60A5FA',
  '#22D3EE',
  '#818CF8',
  '#34D399',
  '#FBBF24',
  '#F472B6',
  '#A78BFA',
  '#38BDF8',
  '#2DD4BF',
  '#FB7185'
];

const renderedTags = computed(() => {
  const pal = themeStore.darkMode ? darkPalette : lightPalette;
  return (props.items || []).map((item, idx) => ({
    ...item,
    size: (idx < 2 ? 'lg' : idx < 5 ? 'md' : 'sm') as 'lg' | 'md' | 'sm',
    color: pal[idx % pal.length]
  }));
});

const selectedKey = ref<string>('');

watch(
  renderedTags,
  list => {
    if (list.length > 0 && !list.some(t => String(t.serviceId) === selectedKey.value)) {
      selectedKey.value = String(list[0].serviceId);
    }
  },
  { immediate: true }
);

const selectedTag = computed(
  () => renderedTags.value.find(t => String(t.serviceId) === selectedKey.value) || renderedTags.value[0]
);

const ctaTarget = computed(() => {
  const isAsset = selectedTag.value?.protocolMode === 'ASSET';
  if (isAsset && hasAuth('governance:catalog:list')) return '/catalog/marketplace';
  if (hasAuth('service:api:list')) return '/service/studio';
  if (hasAuth('governance:catalog:list')) return '/catalog/marketplace';
  return '';
});

function getSizeClass(size: 'lg' | 'md' | 'sm') {
  if (size === 'lg') return 'px-13px py-6px text-14px font-700';
  if (size === 'md') return 'px-11px py-5px text-13px font-600';
  return 'px-9px py-4px text-12px font-500';
}
</script>

<template>
  <div class="h-full min-h-290px flex flex-col">
    <div class="mb-10px flex items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <div class="flex-center h-28px w-28px rd-8px bg-purple-500/12 text-purple-500">
          <SvgIcon icon="ph:sparkle-duotone" class="text-18px" />
        </div>
        <span class="text-16px text-slate-800 font-700 dark:text-slate-100">热点服务与活跃资产</span>
      </div>
      <NButton v-if="ctaTarget" size="tiny" quaternary @click="router.push(ctaTarget)">TOP 10 实测</NButton>
    </div>

    <div v-if="renderedTags.length === 0" class="flex flex-1 items-center justify-center text-13px text-slate-400">
      暂无活跃开放服务或编目资产
    </div>

    <template v-else>
      <div class="flex flex-1 flex-wrap content-center items-center justify-center gap-8px py-6px">
        <button
          v-for="tag in renderedTags"
          :key="String(tag.serviceId)"
          type="button"
          class="max-w-170px cursor-pointer truncate rd-full border transition-all duration-200 hover:-translate-y-1px"
          :class="getSizeClass(tag.size)"
          :style="{
            color: selectedKey === String(tag.serviceId) ? '#ffffff' : tag.color,
            backgroundColor: selectedKey === String(tag.serviceId) ? tag.color : `${tag.color}16`,
            borderColor: selectedKey === String(tag.serviceId) ? tag.color : `${tag.color}38`,
            boxShadow: selectedKey === String(tag.serviceId) ? `0 6px 16px ${tag.color}40` : 'none'
          }"
          @click="selectedKey = String(tag.serviceId)"
          @mouseenter="selectedKey = String(tag.serviceId)"
        >
          {{ tag.name }}
        </button>
      </div>

      <div
        v-if="selectedTag"
        class="mt-8px flex items-center justify-between gap-8px rd-10px bg-slate-50 px-12px py-10px text-12px dark:bg-white/4"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-6px">
            <span class="h-7px w-7px shrink-0 rd-full" :style="{ backgroundColor: selectedTag.color }"></span>
            <span class="truncate text-slate-800 font-600 dark:text-slate-100">{{ selectedTag.name }}</span>
            <span class="truncate text-slate-400">· {{ selectedTag.domain }}</span>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-10px tabular-nums">
          <span class="text-slate-500 dark:text-slate-300">
            {{ selectedTag.protocolMode === 'ASSET' ? '行数' : '调用' }}
            <strong :style="{ color: selectedTag.color }">{{ Number(selectedTag.calls).toLocaleString() }}</strong>
          </span>
          <span v-if="selectedTag.successRate != null" class="text-emerald-500 font-600">
            可用 {{ selectedTag.successRate }}%
          </span>
        </div>
      </div>
    </template>
  </div>
</template>
