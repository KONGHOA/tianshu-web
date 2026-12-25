<script setup lang="ts">
import { computed, ref } from 'vue';
import { useThemeStore } from '@/store/modules/theme';
import '@/styles/css/workspace-shell.css';

defineOptions({
  name: 'WorkspaceShell'
});

interface Props {
  /** 是否启用左侧发丝线可折叠目录栏 */
  hasSider?: boolean;
  /** 侧栏标题 */
  siderTitle?: string;
  /** 桌面端侧栏宽度（px） */
  siderWidth?: number;
  /** 移动端打开侧栏按钮文案 */
  mobileSiderLabel?: string;
  /** 是否显示顶栏（默认 true） */
  showToolbar?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  hasSider: false,
  siderTitle: '',
  siderWidth: 216,
  mobileSiderLabel: '目录',
  showToolbar: true
});

const siderCollapsed = defineModel<boolean>('siderCollapsed', { default: false });
const mobileSiderVisible = ref(false);
const themeStore = useThemeStore();

const siderStyle = computed(() => ({
  width: `${props.siderWidth}px`
}));

function closeMobileSider() {
  mobileSiderVisible.value = false;
}

defineExpose({
  closeMobileSider
});
</script>

<template>
  <div
    class="rbac-theme-scope min-h-500px flex-col-stretch overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <section class="rbac-shell">
      <!-- 1. 统一单层 52px 精密顶栏 -->
      <header v-if="showToolbar" class="rbac-toolbar">
        <div class="min-w-0 flex flex-wrap items-center gap-8px">
          <template v-if="hasSider">
            <NTooltip trigger="hover">
              <template #trigger>
                <button
                  type="button"
                  :aria-label="siderCollapsed ? `展开${siderTitle || '目录'}` : `收起${siderTitle || '目录'}`"
                  :aria-expanded="!siderCollapsed"
                  class="rbac-focus-ring rbac-tool-btn is-icon rbac-desktop-only"
                  @click="siderCollapsed = !siderCollapsed"
                >
                  <icon-carbon-side-panel-open v-if="siderCollapsed" class="text-15px" />
                  <icon-carbon-side-panel-close v-else class="text-15px" />
                </button>
              </template>
              {{ siderCollapsed ? `展开${siderTitle || '目录'}` : `收起${siderTitle || '目录'}` }}
            </NTooltip>

            <button
              type="button"
              :aria-label="`打开${siderTitle || '目录'}`"
              class="rbac-focus-ring rbac-tool-btn rbac-mobile-only"
              @click="mobileSiderVisible = true"
            >
              <icon-carbon-side-panel-open class="text-14px" />
              <span>{{ mobileSiderLabel }}</span>
            </button>
          </template>

          <slot name="leading" />
        </div>

        <div class="flex flex-1 flex-wrap items-center justify-start gap-8px xl:justify-center">
          <slot name="search" />
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-7px">
          <slot name="actions" />
        </div>
      </header>

      <!-- 2. 按需活跃筛选条 & 批量浮条 -->
      <slot name="filters" />
      <slot name="batch" />

      <!-- 3. 主体区域：可选发丝线分栏 + 无缝主画布 -->
      <div class="min-h-0 flex flex-1 overflow-hidden">
        <aside v-if="hasSider" v-show="!siderCollapsed" class="rbac-split-aside hidden lg:flex" :style="siderStyle">
          <div v-if="siderTitle || $slots['sider-extra']" class="rbac-aside-head">
            <span class="truncate text-12.5px text-[var(--rbac-ink-primary)] font-600">{{ siderTitle }}</span>
            <div class="flex shrink-0 items-center gap-4px">
              <slot name="sider-extra" />
            </div>
          </div>
          <slot name="sider" />
        </aside>

        <main class="min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden bg-[var(--rbac-surface)]">
          <slot />
          <div v-if="$slots.footer" class="rbac-footer-bar">
            <slot name="footer" />
          </div>
        </main>
      </div>
    </section>

    <!-- 窄屏目录抽屉 -->
    <NDrawer v-if="hasSider" v-model:show="mobileSiderVisible" placement="left" :width="280">
      <NDrawerContent :title="siderTitle || mobileSiderLabel" closable body-content-style="padding: 12px">
        <div class="h-full flex flex-col">
          <slot name="sider" />
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 页面附属弹窗与抽屉 -->
    <slot name="modals" />
  </div>
</template>

<style scoped></style>
