<script setup lang="ts">
import { computed, ref } from 'vue';

defineOptions({
  name: 'HotModelTags'
});

interface HotTag {
  name: string;
  calls: number;
  domain: string;
  accuracy: string;
  size: 'lg' | 'md' | 'sm';
  color: string;
}

const tags: HotTag[] = [
  { name: '涉诈高危', calls: 1084, domain: '案件专题域 · 主题库', accuracy: '98.4%', size: 'lg', color: '#EF4444' },
  { name: '时空交集', calls: 926, domain: '时空轨迹域 · 业务库', accuracy: '97.9%', size: 'lg', color: '#2563EB' },
  { name: '车辆轨迹', calls: 812, domain: '卡口资源域 · 资源库', accuracy: '99.1%', size: 'md', color: '#06B6D4' },
  { name: '同行同住', calls: 724, domain: '关系图谱域 · 主题库', accuracy: '96.8%', size: 'md', color: '#6366F1' },
  { name: '重点前科', calls: 658, domain: '人员基础域 · 业务库', accuracy: '99.5%', size: 'md', color: '#F59E0B' },
  { name: '常住异动', calls: 604, domain: '人口管理域 · 资源库', accuracy: '97.2%', size: 'sm', color: '#10B981' },
  { name: '涉毒网络', calls: 512, domain: '专项研判域 · 业务库', accuracy: '96.5%', size: 'sm', color: '#EC4899' },
  { name: '资金洗钱', calls: 468, domain: '涉案资金域 · 主题库', accuracy: '98.0%', size: 'sm', color: '#8B5CF6' },
  { name: '敏感区域', calls: 326, domain: '电子围栏域 · 资源库', accuracy: '98.7%', size: 'sm', color: '#0EA5E9' },
  { name: '异地登录', calls: 218, domain: '安全审计域 · 业务库', accuracy: '99.2%', size: 'sm', color: '#14B8A6' }
];

const selectedName = ref<string>('涉诈高危');
const selectedTag = computed(() => tags.find(t => t.name === selectedName.value) || tags[0]);

function getSizeClass(size: HotTag['size']) {
  if (size === 'lg') return 'px-14px py-7px text-15px font-700';
  if (size === 'md') return 'px-12px py-6px text-13px font-600';
  return 'px-10px py-5px text-12px font-500';
}
</script>

<template>
  <div class="h-full min-h-290px flex flex-col">
    <div class="mb-10px flex items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <div class="flex-center h-28px w-28px rd-8px bg-purple-500/12 text-purple-500">
          <SvgIcon icon="ph:sparkle-duotone" class="text-18px" />
        </div>
        <span class="text-16px text-slate-800 font-700 dark:text-slate-100">热点标签与模型</span>
      </div>
      <span class="text-12px text-slate-400">TOP 10 活跃调用</span>
    </div>

    <div class="flex flex-1 flex-wrap content-center items-center justify-center gap-10px py-8px">
      <button
        v-for="tag in tags"
        :key="tag.name"
        type="button"
        class="cursor-pointer rd-full border transition-all duration-200 hover:-translate-y-1px"
        :class="getSizeClass(tag.size)"
        :style="{
          color: selectedName === tag.name ? '#ffffff' : tag.color,
          backgroundColor: selectedName === tag.name ? tag.color : `${tag.color}16`,
          borderColor: selectedName === tag.name ? tag.color : `${tag.color}38`,
          boxShadow: selectedName === tag.name ? `0 6px 16px ${tag.color}40` : 'none'
        }"
        @click="selectedName = tag.name"
        @mouseenter="selectedName = tag.name"
      >
        {{ tag.name }}
      </button>
    </div>

    <div
      class="mt-8px flex items-center justify-between gap-8px rd-10px bg-slate-50 px-12px py-10px text-12px dark:bg-white/4"
    >
      <div class="min-w-0">
        <div class="flex items-center gap-6px">
          <span class="h-7px w-7px rd-full" :style="{ backgroundColor: selectedTag.color }"></span>
          <span class="text-slate-800 font-600 dark:text-slate-100">{{ selectedTag.name }}</span>
          <span class="truncate text-slate-400">· {{ selectedTag.domain }}</span>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-12px tabular-nums">
        <span class="text-slate-500 dark:text-slate-300">
          调用
          <strong :style="{ color: selectedTag.color }">{{ selectedTag.calls }}</strong>
          次
        </span>
        <span class="text-emerald-500 font-600">命中 {{ selectedTag.accuracy }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped></style>
