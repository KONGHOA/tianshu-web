<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Compartment, EditorState } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  indentOnInput,
  syntaxHighlighting
} from '@codemirror/language';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { MySQL, PLSQL, PostgreSQL, StandardSQL, sql } from '@codemirror/lang-sql';
import type { SQLNamespace } from '@codemirror/lang-sql';
import { tags as t } from '@lezer/highlight';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({
  name: 'SqlCodeEditor'
});

export interface SqlSchemaTableMeta {
  tableName: string;
  displayName?: string;
  schemaName?: string;
  columns: Array<{ name: string; dataType?: string; comment?: string; pk?: boolean }>;
}

interface Props {
  modelValue: string;
  dialect?: string;
  tables?: SqlSchemaTableMeta[];
  placeholder?: string;
  readonly?: boolean;
  minHeight?: string;
  maxHeight?: string;
}

const props = withDefaults(defineProps<Props>(), {
  dialect: 'postgresql',
  tables: () => [],
  placeholder: '输入 SQL 语句，按 Ctrl/Cmd + Enter 执行当前语句或选中区域...',
  readonly: false,
  minHeight: '180px',
  maxHeight: '100%'
});

const emit = defineEmits<{
  (e: 'update:modelValue', val: string): void;
  (e: 'execute', targetSql: string): void;
  (e: 'format'): void;
  (e: 'save'): void;
}>();

const themeStore = useThemeStore();
const containerRef = ref<HTMLElement | null>(null);
let view: EditorView | null = null;
let syncingFromProp = false;

const themeCompartment = new Compartment();
const langCompartment = new Compartment();
const readonlyCompartment = new Compartment();

const lightHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#1d4ed8', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: '#047857' },
  { tag: t.number, color: '#b45309' },
  { tag: t.comment, color: '#64748b', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation], color: '#475569' },
  { tag: [t.variableName, t.propertyName], color: '#0f172a' },
  { tag: t.typeName, color: '#7c3aed' }
]);

const darkHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#60a5fa', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: '#34d399' },
  { tag: t.number, color: '#fbbf24' },
  { tag: t.comment, color: '#94a3b8', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation], color: '#cbd5e1' },
  { tag: [t.variableName, t.propertyName], color: '#f1f5f9' },
  { tag: t.typeName, color: '#c084fc' }
]);

function buildThemeExtension(isDark: boolean): Extension {
  const base = EditorView.theme(
    {
      '&': {
        height: '100%',
        minHeight: props.minHeight,
        maxHeight: props.maxHeight,
        fontSize: '13px',
        fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
        backgroundColor: isDark ? '#141518' : '#ffffff',
        color: isDark ? '#e2e8f0' : '#0f172a'
      },
      '.cm-scroller': {
        overflow: 'auto',
        lineHeight: '1.6'
      },
      '.cm-content': {
        padding: '10px 0',
        caretColor: isDark ? '#60a5fa' : '#2563eb'
      },
      '.cm-gutters': {
        backgroundColor: isDark ? '#181a1f' : '#f8fafc',
        color: isDark ? '#64748b' : '#94a3b8',
        borderRight: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
        userSelect: 'none'
      },
      '.cm-activeLine': {
        backgroundColor: isDark ? 'rgba(59,130,246,0.09)' : 'rgba(37,99,235,0.05)'
      },
      '.cm-activeLineGutter': {
        backgroundColor: isDark ? 'rgba(59,130,246,0.14)' : 'rgba(37,99,235,0.08)',
        color: isDark ? '#e2e8f0' : '#1e293b'
      },
      '&.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: isDark ? 'rgba(96,165,250,0.28)' : 'rgba(37,99,235,0.18)'
      },
      '.cm-tooltip.cm-tooltip-autocomplete': {
        backgroundColor: isDark ? '#1e222a' : '#ffffff',
        border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #cbd5e1',
        borderRadius: '8px',
        boxShadow: '0 8px 24px rgba(15,23,42,0.18)'
      },
      '.cm-tooltip-autocomplete ul li': {
        padding: '4px 10px',
        color: isDark ? '#e2e8f0' : '#0f172a'
      },
      '.cm-tooltip-autocomplete ul li[aria-selected]': {
        backgroundColor: isDark ? '#2563eb' : '#eff6ff',
        color: isDark ? '#ffffff' : '#1d4ed8'
      },
      '.cm-completionDetail': {
        marginLeft: '8px',
        fontSize: '11px',
        opacity: '0.78'
      }
    },
    { dark: isDark }
  );
  return [
    base,
    syntaxHighlighting(isDark ? darkHighlight : lightHighlight),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true })
  ];
}

function resolveSqlDialect(raw?: string) {
  const d = (raw || '').toLowerCase();
  if (d === 'mysql' || d === 'doris' || d === 'mariadb') return MySQL;
  if (d === 'oracle' || d === 'dm' || d === 'dameng') return PLSQL;
  if (d === 'postgresql' || d === 'pg' || d === 'kingbase' || d === 'opengauss') return PostgreSQL;
  return StandardSQL;
}

/**
 * 构建带中文业务注释的表/列离线补全源（零网络请求延迟）
 */
function buildLanguageExtension(): Extension {
  const schemaMap: SQLNamespace = {};
  const tableCompletions: Completion[] = [];
  const columnCompletions: Completion[] = [];

  for (const tbl of props.tables || []) {
    if (!tbl.tableName) continue;
    schemaMap[tbl.tableName] = (tbl.columns || []).map(c => c.name);
    tableCompletions.push({
      label: tbl.tableName,
      type: 'class',
      detail: tbl.displayName ? `${tbl.displayName}` : '物理表',
      boost: 2
    });
    for (const c of tbl.columns || []) {
      columnCompletions.push({
        label: c.name,
        type: 'property',
        detail: `${tbl.tableName} · ${c.comment || c.dataType || ''}`,
        boost: 1
      });
    }
  }

  const businessCommentSource = (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[\w.$]+/);
    if (!word && !context.explicit) return null;
    const raw = word ? word.text : '';
    const dotIdx = raw.lastIndexOf('.');
    if (dotIdx >= 0) {
      const prefixTbl = raw.slice(0, dotIdx).toLowerCase();
      const matchedTbl = (props.tables || []).find(item => item.tableName.toLowerCase() === prefixTbl);
      if (matchedTbl) {
        return {
          from: (word?.from ?? context.pos) + dotIdx + 1,
          options: matchedTbl.columns.map(c => ({
            label: c.name,
            type: 'property',
            detail: `${c.dataType || ''}${c.comment ? ` · ${c.comment}` : ''}`,
            boost: c.pk ? 5 : 3
          }))
        };
      }
    }
    if (tableCompletions.length === 0) return null;
    const from = word ? word.from : context.pos;
    return {
      from,
      options: [...tableCompletions, ...columnCompletions.slice(0, 600)]
    };
  };

  return [
    sql({
      dialect: resolveSqlDialect(props.dialect),
      schema: schemaMap,
      upperCaseKeywords: true
    }),
    autocompletion({
      override: undefined,
      activateOnTyping: true,
      maxRenderedOptions: 60
    }),
    EditorState.languageData.of(() => [{ autocomplete: businessCommentSource }])
  ];
}

function getSelectedText(): string {
  if (!view) return '';
  const sel = view.state.selection.main;
  if (sel.empty) return '';
  return view.state.sliceDoc(sel.from, sel.to).trim();
}

/**
 * 智能提取光标所在单条 SQL 语句（按分号切分并跳过字符串字面量）
 */
function getStatementAtCursor(): string {
  if (!view) return props.modelValue;
  const selected = getSelectedText();
  if (selected) return selected;

  const doc = view.state.doc.toString();
  const pos = view.state.selection.main.head;
  let start = 0;
  let end = doc.length;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < doc.length; i++) {
    const ch = doc[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === ';' && !inSingle && !inDouble) {
      if (i < pos) {
        start = i + 1;
      } else {
        end = i;
        break;
      }
    }
  }
  const piece = doc.slice(start, end).trim();
  return piece || doc.trim();
}

function insertText(snippet: string) {
  if (!view) return;
  const sel = view.state.selection.main;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: snippet },
    selection: { anchor: sel.from + snippet.length }
  });
  view.focus();
}

/** 将剪贴板多行文本转换为标准 SQL IN 列表（'v1', 'v2'）插入光标位置 */
async function pasteAsInClause(): Promise<number> {
  if (!navigator.clipboard?.readText) return 0;
  const text = await navigator.clipboard.readText();
  const items = text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (items.length === 0) return 0;
  const formatted = items.map(v => `'${v.replace(/'/g, "''")}'`).join(', ');
  insertText(formatted);
  return items.length;
}

function focus() {
  view?.focus();
}

defineExpose({
  getSelectedText,
  getStatementAtCursor,
  insertText,
  pasteAsInClause,
  focus
});

onMounted(() => {
  if (!containerRef.value) return;
  const customKeymap = keymap.of([
    {
      key: 'Mod-Enter',
      run: () => {
        emit('execute', getStatementAtCursor());
        return true;
      }
    },
    {
      key: 'Mod-Shift-f',
      run: () => {
        emit('format');
        return true;
      }
    },
    {
      key: 'Mod-s',
      run: () => {
        emit('save');
        return true;
      }
    }
  ]);

  const state = EditorState.create({
    doc: props.modelValue || '',
    extensions: [
      customKeymap,
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      foldGutter(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      highlightSelectionMatches(),
      cmPlaceholder(props.placeholder),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...completionKeymap,
        indentWithTab
      ]),
      themeCompartment.of(buildThemeExtension(themeStore.darkMode)),
      langCompartment.of(buildLanguageExtension()),
      readonlyCompartment.of(EditorState.readOnly.of(props.readonly)),
      EditorView.updateListener.of(update => {
        if (update.docChanged && !syncingFromProp) {
          emit('update:modelValue', update.state.doc.toString());
        }
      })
    ]
  });

  view = new EditorView({
    state,
    parent: containerRef.value
  });
});

watch(
  () => props.modelValue,
  val => {
    if (!view) return;
    const current = view.state.doc.toString();
    if (val !== current) {
      syncingFromProp = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: val || '' }
      });
      syncingFromProp = false;
    }
  }
);

watch(
  () => themeStore.darkMode,
  isDark => {
    view?.dispatch({
      effects: themeCompartment.reconfigure(buildThemeExtension(isDark))
    });
  }
);

watch(
  () => [props.dialect, props.tables] as const,
  () => {
    view?.dispatch({
      effects: langCompartment.reconfigure(buildLanguageExtension())
    });
  }
);

watch(
  () => props.readonly,
  ro => {
    view?.dispatch({
      effects: readonlyCompartment.reconfigure(EditorState.readOnly.of(ro))
    });
  }
);

onBeforeUnmount(() => {
  view?.destroy();
  view = null;
});
</script>

<template>
  <div
    ref="containerRef"
    class="sql-cm-editor h-full w-full overflow-hidden rd-8px border border-slate-200/85 dark:border-white/10"
  />
</template>
