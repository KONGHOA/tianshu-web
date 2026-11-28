<script setup lang="ts">
import { computed } from 'vue';
import type { Component } from 'vue';
import { loginModuleRecord } from '@/constants/app';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import loginBackground from '@/assets/svg-icon/login-background.svg';
import loginBackgroundDark from '@/assets/svg-icon/login-background-dark.svg';
import { $t } from '@/locales';
import PwdLogin from './modules/pwd-login.vue';
import ResetPwd from './modules/reset-pwd.vue';

interface Props {
  /** The login module */
  module?: UnionKey.LoginModule;
}

const props = defineProps<Props>();

const appStore = useAppStore();
const themeStore = useThemeStore();

interface LoginModule {
  label: App.I18n.I18nKey;
  component: Component;
}

const moduleMap: Record<UnionKey.LoginModule, LoginModule> = {
  'pwd-login': { label: loginModuleRecord['pwd-login'], component: PwdLogin },
  'code-login': { label: loginModuleRecord['pwd-login'], component: PwdLogin },
  register: { label: loginModuleRecord['pwd-login'], component: PwdLogin },
  'reset-pwd': { label: loginModuleRecord['reset-pwd'], component: ResetPwd },
  'bind-wechat': { label: loginModuleRecord['pwd-login'], component: PwdLogin }
};

const activeModule = computed(() => moduleMap[props.module || 'pwd-login']);
</script>

<template>
  <div class="login-shell scroll box-border size-full flex bg-white" :class="{ 'is-dark': themeStore.darkMode }">
    <div
      class="relative box-border hidden h-full w-65vw flex-col justify-between overflow-hidden bg-primary-50 xl:flex dark:bg-[#060d1c]"
    >
      <div class="relative z-100 flex shrink-0 items-center pl-30px pt-30px">
        <SystemLogo class="fill-primary text-32px" />
        <h3 class="ml-10px text-20px font-400">{{ $t('system.title') }}</h3>
      </div>
      <div class="relative z-10 min-h-0 flex flex-1 items-center justify-center px-6% py-16px">
        <img
          class="h-full max-h-[68vh] max-w-[78%] w-full object-contain"
          :src="themeStore.darkMode ? loginBackgroundDark : loginBackground"
          alt="天枢大数据治理平台星轨拓扑"
        />
      </div>
      <div class="relative z-10 shrink-0 px-24px pb-[clamp(36px,6vh,80px)] pt-8px text-center">
        <h1 class="text-[clamp(22px,1.7vw,32px)] font-500">{{ $t('page.login.common.title') }}</h1>
        <p class="mt-8px text-[clamp(13px,0.95vw,17px)] color-gray-500 dark:text-slate-300/80">
          {{ $t('page.login.common.subTitle') }}
        </p>
      </div>
      <WaveBg class="absolute inset-0" />
    </div>
    <div
      class="login-right relative min-h-screen flex flex-col flex-1 justify-between overflow-hidden bg-white xl:min-h-full sm:!w-full"
    >
      <div class="login-right-aura pointer-events-none absolute inset-0"></div>
      <header class="relative z-10 flex-y-center justify-between px-30px pt-30px xl:justify-end">
        <div class="relative z-100 flex items-center xl:hidden">
          <SystemLogo class="fill-primary text-32px" />
          <h3 class="ml-10px text-20px font-400">{{ $t('system.title') }}</h3>
        </div>
        <div class="flex items-center justify-end">
          <ThemeSchemaSwitch
            :theme-schema="themeStore.themeScheme"
            :show-tooltip="false"
            class="text-20px lt-sm:text-18px"
            @switch="themeStore.toggleThemeScheme"
          />
          <LangSwitch
            v-if="themeStore.header.multilingual.visible"
            :lang="appStore.locale"
            :lang-options="appStore.localeOptions"
            :show-tooltip="false"
            class="text-20px lt-sm:text-18px"
            @change-lang="appStore.changeLocale"
          />
        </div>
      </header>
      <main class="relative z-10 flex flex-1 items-center justify-center px-24px py-24px">
        <div class="login-form-card max-w-420px w-full">
          <Transition :name="themeStore.page.animateMode" mode="out-in" appear>
            <component :is="activeModule.component" />
          </Transition>
        </div>
      </main>
      <footer class="relative z-10 w-full shrink-0 pb-20px pt-8px text-center text-12px color-gray-500">
        <span class="color-gray-500 dark:text-slate-400/75">Copyright © 2026 天枢大数据治理平台</span>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.scroll {
  overflow: auto;
}

.scroll::-webkit-scrollbar {
  display: none;
}

.scroll {
  -ms-overflow-style: none;
}

.scroll {
  scrollbar-width: none;
}

.login-right {
  border-left: 1px solid rgb(226 232 240 / 65%);
}

.login-right-aura {
  opacity: 0;
  transition: opacity 0.4s ease;
}

.login-shell.is-dark {
  background-color: #091122;
}

.login-shell.is-dark .login-right {
  background-color: #091122;
  border-left: 1px solid rgb(96 165 250 / 10%);
}

.login-shell.is-dark .login-right-aura {
  opacity: 1;
  background:
    radial-gradient(ellipse 88% 58% at 0% 48%, rgb(37 99 235 / 15%) 0%, transparent 68%),
    radial-gradient(circle at 86% 14%, rgb(6 182 212 / 10%) 0%, transparent 52%);
}

.login-shell.is-dark .login-form-card {
  padding: 36px 32px 28px;
  background: rgb(13 24 46 / 62%);
  border: 1px solid rgb(96 165 250 / 16%);
  border-radius: 18px;
  box-shadow: 0 24px 60px rgb(2 8 24 / 52%);
  backdrop-filter: blur(12px);
}
</style>
