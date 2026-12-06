<script setup lang="ts">
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useNoticeStore } from '@/store/modules/notice';
import { formatAlertCategoryLabel, formatNoticeTime } from '@/utils/sse-message';
import type { NoticeSeverity } from '@/utils/sse-message';

defineOptions({
  name: 'MessgaeButton'
});

const show = ref(false);
const noticeStore = useNoticeStore();
const { state } = storeToRefs(noticeStore);

const noticeNum = computed(() => {
  return state.value.notices.filter(notice => !notice.read).length || 0;
});

function getSeverityMeta(severity?: NoticeSeverity): {
  label: string;
  tagType: 'error' | 'warning' | 'info';
} {
  if (severity === 'CRITICAL') {
    return { label: '严重', tagType: 'error' };
  }
  if (severity === 'WARN') {
    return { label: '告警', tagType: 'warning' };
  }
  return { label: '通知', tagType: 'info' };
}
</script>

<template>
  <NPopover v-model:show="show" trigger="click" arrow-point-to-center raw class="border-rounded-6px">
    <template #trigger>
      <NTooltip :disabled="show">
        <template #trigger>
          <NButton quaternary class="bell-button h-36px text-icon" :focusable="false">
            <NBadge :value="noticeNum" :max="99" :offset="[2, -2]">
              <div class="bell-icon flex-center gap-8px">
                <SvgIcon local-icon="bell" />
              </div>
            </NBadge>
          </NButton>
        </template>
        {{ $t('page.home.message') }}
      </NTooltip>
    </template>
    <NCard size="small" :bordered="false" class="w-380px" header-class="p-0" :segmented="{ content: true }">
      <template #header>
        <div class="flex items-center gap-8px">
          <span class="font-600">通知公告</span>
          <NTag v-if="noticeNum > 0" size="tiny" round type="error" :bordered="false">{{ noticeNum }} 条未读</NTag>
        </div>
      </template>
      <template #header-extra>
        <div class="flex items-center gap-2px">
          <NTooltip placement="left" :z-index="98">
            <template #trigger>
              <NPopconfirm @positive-click="() => noticeStore.readAll()">
                <template #trigger>
                  <NButton quaternary size="small" :disabled="noticeNum === 0">
                    <div class="flex-center">
                      <SvgIcon icon="lucide:mail-check" class="text-16px" />
                    </div>
                  </NButton>
                </template>
                确定全部已读吗？
              </NPopconfirm>
            </template>
            一键已读
          </NTooltip>
          <NTooltip v-if="state?.notices?.length" placement="left" :z-index="98">
            <template #trigger>
              <NPopconfirm @positive-click="() => noticeStore.clearNotice()">
                <template #trigger>
                  <NButton quaternary size="small">
                    <div class="flex-center">
                      <SvgIcon icon="lucide:trash-2" class="text-15px" />
                    </div>
                  </NButton>
                </template>
                确定清空全部通知吗？
              </NPopconfirm>
            </template>
            清空列表
          </NTooltip>
        </div>
      </template>
      <NScrollbar class="h-300px">
        <template v-if="state?.notices?.length">
          <template v-for="(item, index) in state.notices" :key="item.eventId ?? `${item.time}-${index}`">
            <NDivider v-show="index !== 0" />
            <div
              class="cursor-pointer rounded-6px px-6px py-4px transition-colors hover:bg-black/4 dark:hover:bg-white/6"
              :class="{ 'opacity-70': item.read }"
              @click="() => noticeStore.readNotice(item)"
            >
              <div class="mb-4px flex items-center justify-between gap-8px">
                <div class="min-w-0 flex items-center gap-6px">
                  <NTag size="tiny" :bordered="false" :type="getSeverityMeta(item.severity).tagType">
                    {{ getSeverityMeta(item.severity).label }}
                  </NTag>
                  <NEllipsis class="max-w-220px text-13px font-600">
                    {{ item.title || '系统消息' }}
                  </NEllipsis>
                </div>
                <NTag size="tiny" :bordered="false" :type="item.read ? 'default' : 'error'">
                  {{ item.read ? '已读' : '未读' }}
                </NTag>
              </div>
              <NEllipsis :line-clamp="2" class="text-12px text-gray-600 leading-18px dark:text-gray-300">
                {{ item.message }}
              </NEllipsis>
              <div
                class="mt-4px flex items-center justify-between text-11px text-gray-500 font-mono tabular-nums dark:text-gray-400"
              >
                <span>{{ formatNoticeTime(item.time) }}</span>
                <span v-if="item.category" class="truncate font-sans">
                  {{ formatAlertCategoryLabel(item.category) }}
                </span>
              </div>
            </div>
          </template>
        </template>
        <NEmpty v-else description="暂无通知公告" class="h-220px flex-center" />
      </NScrollbar>
    </NCard>
  </NPopover>
</template>

<style scoped lang="scss">
:deep(.n-divider) {
  margin: 12px 0;
}

:deep(.n-thing-header) {
  margin-bottom: 1px !important;
}

:deep(.n-thing-main__content) {
  margin-top: 0 !important;
}

:deep(.messgae-popover) {
  padding: 0 !important;
}

:deep(.n-badge-sup) {
  padding: 0 5px !important;
  font-size: 10px !important;
  height: 15px !important;
  line-height: 15px !important;
}

.bell-button {
  &:hover {
    .bell-icon {
      animation: bell-ring 1s both;
    }
  }
}

@keyframes bell-ring {
  0%,
  100% {
    transform-origin: top;
  }

  15% {
    transform: rotateZ(10deg);
  }

  30% {
    transform: rotateZ(-10deg);
  }

  45% {
    transform: rotateZ(5deg);
  }

  60% {
    transform: rotateZ(-5deg);
  }

  75% {
    transform: rotateZ(2deg);
  }
}
</style>
