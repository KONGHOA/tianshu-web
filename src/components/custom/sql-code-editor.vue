<script lang="ts">
export type SqlEditorThemeKey = 'catppuccin' | 'tokyo-night' | 'one-dark' | 'classic';

export const SQL_EDITOR_THEME_OPTIONS: Array<{ label: string; value: SqlEditorThemeKey }> = [
  { label: 'Catppuccin（柔和 · 默认）', value: 'catppuccin' },
  { label: 'Tokyo Night（深邃科技）', value: 'tokyo-night' },
  { label: 'One Dark / Light（经典）', value: 'one-dark' },
  { label: '天枢经典（简约蓝）', value: 'classic' }
];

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
</script>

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

interface Props {
  modelValue: string;
  dialect?: string;
  theme?: SqlEditorThemeKey;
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
  theme: 'catppuccin',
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

interface SqlThemePalette {
  bg: string;
  fg: string;
  gutterBg: string;
  gutterFg: string;
  gutterBorder: string;
  activeLine: string;
  activeGutterBg: string;
  activeGutterFg: string;
  caret: string;
  selection: string;
  matchBg: string;
  bracketBg: string;
  bracketBorder: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipActiveBg: string;
  tooltipActiveFg: string;
  keyword: string;
  builtin: string;
  typeName: string;
  string: string;
  quotedId: string;
  number: string;
  boolNull: string;
  specialVar: string;
  identifier: string;
  operator: string;
  punctuation: string;
  comment: string;
}

/** 4 套 GitHub 热门 MIT 开源双主题配色（浅色/深色均对齐天枢界面与 AA 对比度） */
const SQL_THEME_PALETTES: Record<SqlEditorThemeKey, { light: SqlThemePalette; dark: SqlThemePalette }> = {
  catppuccin: {
    light: {
      bg: '#ffffff',
      fg: '#4c4f69',
      gutterBg: '#f8fafc',
      gutterFg: '#6c6f85',
      gutterBorder: 'rgba(226,232,240,0.85)',
      activeLine: 'rgba(136,57,239,0.045)',
      activeGutterBg: 'rgba(136,57,239,0.08)',
      activeGutterFg: '#4c4f69',
      caret: '#8839ef',
      selection: 'rgba(136,57,239,0.16)',
      matchBg: 'rgba(30,102,245,0.13)',
      bracketBg: 'rgba(136,57,239,0.16)',
      bracketBorder: '#8839ef',
      tooltipBg: '#ffffff',
      tooltipBorder: '#dce0e8',
      tooltipActiveBg: 'rgba(136,57,239,0.1)',
      tooltipActiveFg: '#8839ef',
      keyword: '#8839ef',
      builtin: '#1e66f5',
      typeName: '#b86e00',
      string: '#40a02b',
      quotedId: '#179299',
      number: '#d25107',
      boolNull: '#d20f39',
      specialVar: '#e64553',
      identifier: '#4c4f69',
      operator: '#0489b1',
      punctuation: '#6c6f85',
      comment: '#7c7f93'
    },
    dark: {
      bg: '#1c1c1e',
      fg: '#cdd6f4',
      gutterBg: '#18191d',
      gutterFg: '#7f849c',
      gutterBorder: 'rgba(255,255,255,0.07)',
      activeLine: 'rgba(203,166,247,0.065)',
      activeGutterBg: 'rgba(203,166,247,0.11)',
      activeGutterFg: '#cdd6f4',
      caret: '#cba6f7',
      selection: 'rgba(137,180,250,0.24)',
      matchBg: 'rgba(137,180,250,0.16)',
      bracketBg: 'rgba(203,166,247,0.22)',
      bracketBorder: '#cba6f7',
      tooltipBg: '#1e1e2e',
      tooltipBorder: 'rgba(203,166,247,0.2)',
      tooltipActiveBg: 'rgba(203,166,247,0.2)',
      tooltipActiveFg: '#f5e0dc',
      keyword: '#cba6f7',
      builtin: '#89b4fa',
      typeName: '#f9e2af',
      string: '#a6e3a1',
      quotedId: '#94e2d5',
      number: '#fab387',
      boolNull: '#f38ba8',
      specialVar: '#f2cdcd',
      identifier: '#cdd6f4',
      operator: '#89dceb',
      punctuation: '#9399b2',
      comment: '#7f849c'
    }
  },
  'tokyo-night': {
    light: {
      bg: '#ffffff',
      fg: '#2c324a',
      gutterBg: '#f6f7fb',
      gutterFg: '#6172b0',
      gutterBorder: 'rgba(226,232,240,0.85)',
      activeLine: 'rgba(46,125,233,0.05)',
      activeGutterBg: 'rgba(46,125,233,0.08)',
      activeGutterFg: '#2c324a',
      caret: '#2e7de9',
      selection: 'rgba(46,125,233,0.16)',
      matchBg: 'rgba(120,71,189,0.13)',
      bracketBg: 'rgba(46,125,233,0.16)',
      bracketBorder: '#2e7de9',
      tooltipBg: '#ffffff',
      tooltipBorder: '#d5d9e8',
      tooltipActiveBg: '#eef4ff',
      tooltipActiveFg: '#2e7de9',
      keyword: '#7847bd',
      builtin: '#2e7de9',
      typeName: '#007197',
      string: '#587539',
      quotedId: '#118c74',
      number: '#b15c00',
      boolNull: '#d22c5d',
      specialVar: '#9854f1',
      identifier: '#2c324a',
      operator: '#007197',
      punctuation: '#6172b0',
      comment: '#6b7394'
    },
    dark: {
      bg: '#1a1b26',
      fg: '#c0caf5',
      gutterBg: '#16161e',
      gutterFg: '#636da6',
      gutterBorder: 'rgba(255,255,255,0.07)',
      activeLine: 'rgba(122,162,247,0.08)',
      activeGutterBg: 'rgba(122,162,247,0.12)',
      activeGutterFg: '#c0caf5',
      caret: '#7aa2f7',
      selection: 'rgba(51,70,124,0.72)',
      matchBg: 'rgba(122,162,247,0.18)',
      bracketBg: 'rgba(122,162,247,0.22)',
      bracketBorder: '#7aa2f7',
      tooltipBg: '#1f2335',
      tooltipBorder: 'rgba(122,162,247,0.24)',
      tooltipActiveBg: 'rgba(122,162,247,0.22)',
      tooltipActiveFg: '#c0caf5',
      keyword: '#bb9af7',
      builtin: '#7aa2f7',
      typeName: '#2ac3de',
      string: '#9ece6a',
      quotedId: '#73daca',
      number: '#ff9e64',
      boolNull: '#f7768e',
      specialVar: '#e0af68',
      identifier: '#c0caf5',
      operator: '#89ddff',
      punctuation: '#9aa5ce',
      comment: '#636da6'
    }
  },
  'one-dark': {
    light: {
      bg: '#ffffff',
      fg: '#383a42',
      gutterBg: '#f8fafc',
      gutterFg: '#696c77',
      gutterBorder: 'rgba(226,232,240,0.85)',
      activeLine: 'rgba(82,111,255,0.045)',
      activeGutterBg: 'rgba(82,111,255,0.08)',
      activeGutterFg: '#383a42',
      caret: '#526fff',
      selection: 'rgba(82,111,255,0.16)',
      matchBg: 'rgba(166,38,164,0.12)',
      bracketBg: 'rgba(82,111,255,0.16)',
      bracketBorder: '#526fff',
      tooltipBg: '#ffffff',
      tooltipBorder: '#d8dce6',
      tooltipActiveBg: '#eef2ff',
      tooltipActiveFg: '#4078f2',
      keyword: '#a626a4',
      builtin: '#4078f2',
      typeName: '#b57600',
      string: '#448c43',
      quotedId: '#0184bc',
      number: '#986801',
      boolNull: '#d63e32',
      specialVar: '#ca1243',
      identifier: '#383a42',
      operator: '#0184bc',
      punctuation: '#696c77',
      comment: '#71747f'
    },
    dark: {
      bg: '#1e2127',
      fg: '#abb2bf',
      gutterBg: '#191b20',
      gutterFg: '#7f848e',
      gutterBorder: 'rgba(255,255,255,0.07)',
      activeLine: 'rgba(97,175,239,0.07)',
      activeGutterBg: 'rgba(97,175,239,0.12)',
      activeGutterFg: '#d7dae0',
      caret: '#528bff',
      selection: 'rgba(62,68,81,0.85)',
      matchBg: 'rgba(97,175,239,0.18)',
      bracketBg: 'rgba(82,139,255,0.22)',
      bracketBorder: '#528bff',
      tooltipBg: '#21252b',
      tooltipBorder: 'rgba(255,255,255,0.12)',
      tooltipActiveBg: 'rgba(97,175,239,0.2)',
      tooltipActiveFg: '#e5e9f0',
      keyword: '#c678dd',
      builtin: '#61afef',
      typeName: '#e5c07b',
      string: '#98c379',
      quotedId: '#56b6c2',
      number: '#d19a66',
      boolNull: '#e06c75',
      specialVar: '#e06c75',
      identifier: '#abb2bf',
      operator: '#56b6c2',
      punctuation: '#8b929e',
      comment: '#7f848e'
    }
  },
  classic: {
    light: {
      bg: '#ffffff',
      fg: '#1f2328',
      gutterBg: '#f8fafc',
      gutterFg: '#64748b',
      gutterBorder: 'rgba(226,232,240,0.85)',
      activeLine: 'rgba(14,66,210,0.04)',
      activeGutterBg: 'rgba(14,66,210,0.07)',
      activeGutterFg: '#1f2328',
      caret: '#0e42d2',
      selection: 'rgba(173,214,255,0.65)',
      matchBg: 'rgba(14,66,210,0.12)',
      bracketBg: 'rgba(14,66,210,0.14)',
      bracketBorder: '#0e42d2',
      tooltipBg: '#ffffff',
      tooltipBorder: '#d0d7de',
      tooltipActiveBg: '#eff6ff',
      tooltipActiveFg: '#0e42d2',
      keyword: '#0e42d2',
      builtin: '#0969da',
      typeName: '#6f42c1',
      string: '#1a7f37',
      quotedId: '#0e7490',
      number: '#b45309',
      boolNull: '#cf222e',
      specialVar: '#953800',
      identifier: '#24292e',
      operator: '#475569',
      punctuation: '#64748b',
      comment: '#6a737d'
    },
    dark: {
      bg: '#1c1c1e',
      fg: '#e5e7eb',
      gutterBg: '#18191d',
      gutterFg: '#8b949e',
      gutterBorder: 'rgba(255,255,255,0.07)',
      activeLine: 'rgba(255,255,255,0.045)',
      activeGutterBg: 'rgba(255,255,255,0.08)',
      activeGutterFg: '#e6edf3',
      caret: '#60a5fa',
      selection: 'rgba(38,79,120,0.85)',
      matchBg: 'rgba(96,165,250,0.16)',
      bracketBg: 'rgba(96,165,250,0.2)',
      bracketBorder: '#60a5fa',
      tooltipBg: '#1c1f26',
      tooltipBorder: 'rgba(255,255,255,0.12)',
      tooltipActiveBg: '#0e42d2',
      tooltipActiveFg: '#ffffff',
      keyword: '#569cd6',
      builtin: '#dcdcaa',
      typeName: '#4ec9b0',
      string: '#ce9178',
      quotedId: '#9cdcfe',
      number: '#b5cea8',
      boolNull: '#f48771',
      specialVar: '#c586c0',
      identifier: '#e6edf3',
      operator: '#d4d4d4',
      punctuation: '#9ca3af',
      comment: '#6a9955'
    }
  }
};

function buildHighlightStyle(p: SqlThemePalette) {
  return HighlightStyle.define([
    { tag: t.keyword, color: p.keyword, fontWeight: '600' },
    { tag: [t.standard(t.name), t.function(t.variableName)], color: p.builtin, fontWeight: '500' },
    { tag: t.typeName, color: p.typeName },
    { tag: t.string, color: p.string },
    { tag: t.special(t.string), color: p.quotedId },
    { tag: t.number, color: p.number },
    { tag: [t.bool, t.null, t.atom], color: p.boolNull, fontWeight: '600' },
    { tag: t.special(t.name), color: p.specialVar },
    { tag: [t.name, t.variableName, t.propertyName], color: p.identifier },
    { tag: [t.operator, t.operatorKeyword], color: p.operator },
    { tag: [t.punctuation, t.paren, t.squareBracket, t.brace, t.bracket], color: p.punctuation },
    { tag: [t.lineComment, t.blockComment, t.comment], color: p.comment, fontStyle: 'italic' }
  ]);
}

function buildThemeExtension(isDark: boolean, themeKey: SqlEditorThemeKey = 'catppuccin'): Extension {
  const family = SQL_THEME_PALETTES[themeKey] || SQL_THEME_PALETTES.catppuccin;
  const p = isDark ? family.dark : family.light;
  const base = EditorView.theme(
    {
      '&': {
        height: '100%',
        minHeight: props.minHeight,
        maxHeight: props.maxHeight,
        fontSize: '13.5px',
        fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
        backgroundColor: p.bg,
        color: p.fg
      },
      '.cm-scroller': {
        overflow: 'auto',
        lineHeight: '1.7',
        scrollbarWidth: 'thin',
        scrollbarColor: isDark ? 'rgba(148,163,184,0.22) transparent' : 'rgba(100,116,139,0.22) transparent'
      },
      '.cm-content': {
        padding: '12px 0',
        caretColor: p.caret
      },
      '.cm-gutters': {
        backgroundColor: p.gutterBg,
        color: p.gutterFg,
        borderRight: `1px solid ${p.gutterBorder}`,
        userSelect: 'none',
        minWidth: '42px',
        paddingTop: '2px'
      },
      '.cm-activeLine': {
        backgroundColor: p.activeLine
      },
      '.cm-activeLineGutter': {
        backgroundColor: p.activeGutterBg,
        color: p.activeGutterFg,
        fontWeight: '600'
      },
      '&.cm-focused': {
        outline: 'none'
      },
      '&.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: p.selection
      },
      '.cm-selectionMatch': {
        backgroundColor: p.matchBg,
        borderRadius: '3px'
      },
      '&.cm-focused .cm-matchingBracket': {
        backgroundColor: p.bracketBg,
        outline: `1px solid ${p.bracketBorder}`,
        borderRadius: '2px'
      },
      '.cm-tooltip.cm-tooltip-autocomplete': {
        backgroundColor: p.tooltipBg,
        border: `1px solid ${p.tooltipBorder}`,
        borderRadius: '8px',
        boxShadow: isDark ? '0 10px 28px rgba(0,0,0,0.45)' : '0 8px 24px rgba(15,23,42,0.14)'
      },
      '.cm-tooltip-autocomplete ul li': {
        padding: '4px 10px',
        color: p.fg,
        fontSize: '12.5px'
      },
      '.cm-tooltip-autocomplete ul li[aria-selected]': {
        backgroundColor: p.tooltipActiveBg,
        color: p.tooltipActiveFg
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
    syntaxHighlighting(buildHighlightStyle(p)),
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
      themeCompartment.of(buildThemeExtension(themeStore.darkMode, props.theme)),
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
  () => [themeStore.darkMode, props.theme] as const,
  ([isDark, themeKey]) => {
    view?.dispatch({
      effects: themeCompartment.reconfigure(buildThemeExtension(isDark, themeKey))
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
