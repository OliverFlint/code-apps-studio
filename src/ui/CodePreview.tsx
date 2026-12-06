import { useEffect, useRef } from 'react';
import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';

const highlighting = HighlightStyle.define([
  { tag: [tags.keyword, tags.bool, tags.null], color: 'light-dark(#662a9e, #d7adff)' },
  { tag: [tags.string, tags.attributeValue], color: 'light-dark(#0b6244, #8addb2)' },
  { tag: [tags.number, tags.regexp], color: 'light-dark(#92400e, #ffc084)' },
  { tag: [tags.typeName, tags.className, tags.tagName], color: 'light-dark(#0057a0, #90caff)' },
  { tag: [tags.propertyName, tags.attributeName], color: 'light-dark(#175c76, #8bdaec)' },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
]);

export function CodePreview({ code, language }: { code: string; language: 'ts' | 'tsx' }) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const view = new EditorView({
      parent: container.current,
      extensions: [
        javascript({ typescript: true, jsx: language === 'tsx' }),
        syntaxHighlighting(highlighting),
        lineNumbers(),
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorView.contentAttributes.of({
          tabindex: '0',
          'aria-label': language === 'tsx' ? 'TSX preview' : 'TypeScript preview',
          'aria-readonly': 'true',
        }),
      ],
    });
    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [language]);

  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== code) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } });
    }
  }, [code, language]);

  return <div className="code-preview" ref={container} />;
}
