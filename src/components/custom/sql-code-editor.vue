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
import { defaultKeymap, history, historyKeymap, indentWithTab, toggleLineComment } from '@codemirror/commands';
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

export interface SqlCursorMetrics {
  line: number;
  col: number;
  selectedChars: number;
  totalLines: number;
}

interface Props {
  modelValue: string;
  dialect?: string;
  tables?: SqlSchemaTableMeta[];
  placeholder?: string;
  readonly?: boolean;
  borderless?: boolean;
  autoAsciiPunctuation?: boolean;
  minHeight?: string;
  maxHeight?: string;
}

const props = withDefaults(defineProps<Props>(), {
  dialect: 'postgresql',
  tables: () => [],
  placeholder: '输入 SQL 语句，按 Ctrl/Cmd + Enter 执行当前语句或选中区域...',
  readonly: false,
  borderless: false,
  autoAsciiPunctuation: true,
  minHeight: '180px',
  maxHeight: '100%'
});

const emit = defineEmits<{
  (e: 'update:modelValue', val: string): void;
  (e: 'execute', targetSql: string): void;
  (e: 'format'): void;
  (e: 'save'): void;
  (e: 'cursorChange', metrics: SqlCursorMetrics): void;
}>();

const themeStore = useThemeStore();
const containerRef = ref<HTMLElement | null>(null);
let view: EditorView | null = null;
let syncingFromProp = false;

const themeCompartment = new Compartment();
const langCompartment = new Compartment();
const readonlyCompartment = new Compartment();

/** 中文全角标点映射表（仅在 SQL 代码区生效，自动避开字符串字面量与注释） */
const CJK_PUNCTUATION_MAP: Record<string, string> = {
  '，': ',',
  '；': ';',
  '（': '(',
  '）': ')',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '。': '.'
};

function isInsideStringOrComment(doc: string, pos: number): boolean {
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  const limit = Math.min(pos, doc.length);
  for (let i = 0; i < limit; i++) {
    const ch = doc[i];
    const next = i + 1 < limit ? doc[i + 1] : '';
    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i++;
        continue;
      }
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
  }
  return inSingle || inDouble || inLineComment || inBlockComment;
}

const lightHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#005cc5', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: '#22863a' },
  { tag: t.number, color: '#b45309' },
  { tag: t.comment, color: '#6a737d', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation], color: '#475569' },
  { tag: [t.variableName, t.propertyName], color: '#24292e' },
  { tag: t.typeName, color: '#6f42c1' }
]);

const darkHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#569cd6', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: '#ce9178' },
  { tag: t.number, color: '#b5cea8' },
  { tag: t.comment, color: '#6a9955', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation], color: '#d4d4d4' },
  { tag: [t.variableName, t.propertyName], color: '#e6edf3' },
  { tag: t.typeName, color: '#4ec9b0' }
]);

function buildThemeExtension(isDark: boolean): Extension {
  const base = EditorView.theme(
    {
      '&': {
        height: '100%',
        minHeight: props.minHeight,
        maxHeight: props.maxHeight,
        fontSize: '13.5px',
        fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
        backgroundColor: isDark ? '#1c1c1e' : '#ffffff',
        color: isDark ? '#e5e7eb' : '#1f2328'
      },
      '.cm-scroller': {
        overflow: 'auto',
        lineHeight: '1.65',
        scrollbarWidth: 'thin',
        scrollbarColor: isDark ? 'rgba(148,163,184,0.22) transparent' : 'rgba(100,116,139,0.22) transparent'
      },
      '.cm-content': {
        padding: '12px 0',
        caretColor: isDark ? '#60a5fa' : '#0e42d2'
      },
      '.cm-gutters': {
        backgroundColor: isDark ? '#18191d' : '#f8fafc',
        color: isDark ? '#8b949e' : '#64748b',
        borderRight: isDark ? '1px solid rgba(255,255,255,0.07)' : '1px solid rgba(226,232,240,0.85)',
        userSelect: 'none',
        minWidth: '42px',
        paddingTop: '2px'
      },
      '.cm-activeLine': {
        backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(14,66,210,0.04)'
      },
      '.cm-activeLineGutter': {
        backgroundColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(14,66,210,0.07)',
        color: isDark ? '#e6edf3' : '#1f2328'
      },
      '&.cm-focused': {
        outline: 'none'
      },
      '&.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: isDark ? 'rgba(38,79,120,0.85)' : 'rgba(173,214,255,0.65)'
      },
      '.cm-tooltip.cm-tooltip-autocomplete': {
        backgroundColor: isDark ? '#1c1f26' : '#ffffff',
        border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid #d0d7de',
        borderRadius: '6px',
        boxShadow: '0 8px 24px rgba(15,23,42,0.2)'
      },
      '.cm-tooltip-autocomplete ul li': {
        padding: '4px 10px',
        color: isDark ? '#e6edf3' : '#24292e',
        fontSize: '12.5px'
      },
      '.cm-tooltip-autocomplete ul li[aria-selected]': {
        backgroundColor: isDark ? '#0e42d2' : '#eff6ff',
        color: isDark ? '#ffffff' : '#0e42d2'
      },
      '.cm-completionDetail': {
        marginLeft: '8px',
        fontSize: '11px',
        opacity: '0.76'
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

/** 一键切换选中文本或当前词大小写（对标 Chat2DB Ctrl+Shift+U） */
function toggleCase() {
  if (!view || props.readonly) return false;
  const sel = view.state.selection.main;
  let from = sel.from;
  let to = sel.to;
  if (sel.empty) {
    const word = view.state.wordAt(sel.head);
    if (!word) return false;
    from = word.from;
    to = word.to;
  }
  const text = view.state.sliceDoc(from, to);
  if (!text) return false;
  const toggled = text === text.toUpperCase() ? text.toLowerCase() : text.toUpperCase();
  view.dispatch({
    changes: { from, to, insert: toggled },
    selection: { anchor: from, head: from + toggled.length }
  });
  view.focus();
  return true;
}

/** 快速切换行注释（对标 Ctrl+/） */
function toggleComment() {
  if (!view || props.readonly) return false;
  const ok = toggleLineComment(view);
  view.focus();
  return ok;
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

function emitCursorMetrics(state: EditorState) {
  const sel = state.selection.main;
  const lineObj = state.doc.lineAt(sel.head);
  emit('cursorChange', {
    line: lineObj.number,
    col: sel.head - lineObj.from + 1,
    selectedChars: Math.abs(sel.to - sel.from),
    totalLines: state.doc.lines
  });
}

defineExpose({
  getSelectedText,
  getStatementAtCursor,
  insertText,
  pasteAsInClause,
  toggleCase,
  toggleComment,
  focus
});

onMounted(() => {
  if (!containerRef.value) return;

  const autoAsciiHandler = EditorView.inputHandler.of((edView, from, to, text) => {
    if (!props.autoAsciiPunctuation || props.readonly || text.length !== 1) return false;
    const mapped = CJK_PUNCTUATION_MAP[text];
    if (!mapped) return false;
    if (isInsideStringOrComment(edView.state.doc.toString(), from)) return false;
    edView.dispatch({
      changes: { from, to, insert: mapped },
      selection: { anchor: from + mapped.length }
    });
    return true;
  });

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
    },
    {
      key: 'Mod-Shift-u',
      run: () => toggleCase()
    }
  ]);

  const state = EditorState.create({
    doc: props.modelValue || '',
    extensions: [
      customKeymap,
      autoAsciiHandler,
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
        if (update.selectionSet || update.docChanged) {
          emitCursorMetrics(update.state);
        }
      })
    ]
  });

  view = new EditorView({
    state,
    parent: containerRef.value
  });
  emitCursorMetrics(view.state);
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
    class="sql-cm-editor h-full w-full overflow-hidden"
    :class="borderless ? '' : 'rd-8px border border-slate-200/85 dark:border-white/10'"
  />
</template>
