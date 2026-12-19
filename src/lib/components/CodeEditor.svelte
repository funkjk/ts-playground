<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { Compartment, EditorState, type Extension } from '@codemirror/state';
  import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
  import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
  import { bracketMatching, defaultHighlightStyle, foldGutter, indentOnInput, syntaxHighlighting } from '@codemirror/language';
  import { javascript } from '@codemirror/lang-javascript';
  import { html } from '@codemirror/lang-html';
  import { css } from '@codemirror/lang-css';
  import { json } from '@codemirror/lang-json';
  import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
  import { oneDark } from '@codemirror/theme-one-dark';
  import { searchKeymap } from '@codemirror/search';
  import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
  import type { FileLanguage, SyntaxDiagnostic } from '$lib/types/domain';

  interface Props {
    value: string;
    language: FileLanguage;
    theme: 'dark' | 'light';
    diagnostics?: SyntaxDiagnostic[];
    readOnly?: boolean;
    onChange: (nextValue: string) => void;
    onRunShortcut: () => void;
    onFocusAiShortcut?: () => void;
  }

  let {
    value,
    language,
    theme,
    diagnostics = [],
    readOnly = false,
    onChange,
    onRunShortcut,
    onFocusAiShortcut,
  }: Props = $props();

  let containerEl: HTMLDivElement | undefined = $state();
  let view: EditorView | undefined;
  let internalUpdate = false;

  const langCompartment = new Compartment();
  const themeCompartment = new Compartment();
  const readOnlyCompartment = new Compartment();
  const lintCompartment = new Compartment();

  function getLanguageExtension(lang: FileLanguage): Extension {
    switch (lang) {
      case 'ts':
        return javascript({ typescript: true, jsx: false });
      case 'tsx':
        return javascript({ typescript: true, jsx: true });
      case 'jsx':
        return javascript({ typescript: false, jsx: true });
      case 'js':
        return javascript({ typescript: false, jsx: false });
      case 'css':
        return css();
      case 'json':
        return json();
      case 'html':
      case 'vue':
      case 'svelte':
        return html();
      default:
        return javascript({ typescript: true });
    }
  }

  function getThemeExtension(mode: 'dark' | 'light'): Extension {
    if (mode === 'dark') {
      return oneDark;
    }
    return [
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      EditorView.theme({
        '&': { backgroundColor: 'var(--background)', color: 'var(--foreground)' },
        '.cm-gutters': {
          backgroundColor: 'var(--muted)',
          color: 'var(--muted-foreground)',
          borderRight: '1px solid var(--border)',
        },
      }),
    ];
  }

  function buildLintExtension(items: SyntaxDiagnostic[]): Extension {
    return linter((editorView) => {
      const doc = editorView.state.doc;
      const result: Diagnostic[] = [];
      for (const item of items) {
        const safeLine = Math.max(1, Math.min(item.line, doc.lines));
        const lineInfo = doc.line(safeLine);
        const from = Math.min(lineInfo.from + Math.max(0, item.column - 1), lineInfo.to);
        const safeEndLine = Math.max(safeLine, Math.min(item.endLine || safeLine, doc.lines));
        const endLineInfo = doc.line(safeEndLine);
        const rawTo = endLineInfo.from + Math.max(0, (item.endColumn || item.column) - 1);
        const to = Math.max(from, Math.min(rawTo > from ? rawTo : from + 1, doc.length));
        result.push({
          from,
          to,
          severity: item.severity,
          message: item.message,
        });
      }
      return result;
    });
  }

  onMount(() => {
    if (!containerEl) return;

    const customKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          onRunShortcut();
          return true;
        },
      },
      {
        key: 'Mod-k',
        run: () => {
          onFocusAiShortcut?.();
          return true;
        },
      },
    ]);

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        lintGutter(),
        customKeymap,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        langCompartment.of(getLanguageExtension(language)),
        themeCompartment.of(getThemeExtension(theme)),
        readOnlyCompartment.of(EditorState.readOnly.of(readOnly)),
        lintCompartment.of(buildLintExtension(diagnostics)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !internalUpdate) {
            onChange(update.state.doc.toString());
          }
        }),
      ],
    });

    view = new EditorView({
      state,
      parent: containerEl,
    });
  });

  $effect(() => {
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (value !== currentDoc) {
      internalUpdate = true;
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
      internalUpdate = false;
    }
  });

  $effect(() => {
    if (!view) return;
    view.dispatch({
      effects: langCompartment.reconfigure(getLanguageExtension(language)),
    });
  });

  $effect(() => {
    if (!view) return;
    view.dispatch({
      effects: themeCompartment.reconfigure(getThemeExtension(theme)),
    });
  });

  $effect(() => {
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(readOnly)),
    });
  });

  $effect(() => {
    if (!view) return;
    view.dispatch({
      effects: lintCompartment.reconfigure(buildLintExtension(diagnostics)),
    });
  });

  onDestroy(() => {
    view?.destroy();
  });
</script>

<div bind:this={containerEl} class="h-full w-full overflow-hidden"></div>
