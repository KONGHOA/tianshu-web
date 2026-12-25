import { defineConfig } from '@soybeanjs/eslint-config-vue';

export default defineConfig({
  'vue/component-name-in-template-casing': [
    'error',
    'PascalCase',
    {
      registeredComponentsOnly: false,
      ignores: ['/^icon-/']
    }
  ],
  // 模板排版统一交由 oxfmt (--check) 单一真相源裁决，避免与 eslint 格式化规则互搏
  'vue/html-indent': 'off',
  'vue/html-closing-bracket-newline': 'off',
  'vue/html-quotes': 'off',
  // v-html 存量冻结与新增强阻断已下沉至 scripts/guard-deterministic.mjs
  'vue/no-v-html': 'off'
});
