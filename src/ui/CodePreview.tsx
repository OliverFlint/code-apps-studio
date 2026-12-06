import { useEffect, useId, useRef, useState } from 'react';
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

type PreviewProps = { code: string; language: 'ts' | 'tsx' };

export function CodePreview({ code, language }: PreviewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(100);
  const label = language === 'tsx' ? 'TSX preview' : 'TypeScript preview';

  return <>
    <div className="code-preview-actions">
      <button ref={expandButton} aria-haspopup="dialog" onClick={() => {
        if (!dialog.current || dialog.current.open) return;
        dialog.current.showModal();
        setExpanded(true);
      }}>Expand preview</button>
    </div>
    <ReadOnlyPreview code={code} language={language} label={label} />
    <dialog className="code-preview-dialog" ref={dialog} aria-labelledby={titleId} onClose={() => {
      setExpanded(false);
      expandButton.current?.focus();
    }}>
      <header>
        <h2 id={titleId}>{label}</h2>
        <div className="actions">
          <label>Text zoom{' '}
            <select value={zoom} onChange={event => setZoom(Number(event.target.value))}>
              {[100, 125, 150, 175, 200].map(level => <option key={level} value={level}>{level}%</option>)}
            </select>
          </label>
          <form method="dialog"><button>Close</button></form>
        </div>
      </header>
      {expanded && <ReadOnlyPreview code={code} language={language} label={`Expanded ${label}`} zoom={zoom} />}
    </dialog>
  </>;
}

function ReadOnlyPreview({ code, language, label, zoom = 100 }: PreviewProps & { label: string; zoom?: number }) {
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
          'aria-label': label,
          'aria-readonly': 'true',
        }),
      ],
    });
    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [language, label]);

  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== code) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } });
    }
  }, [code, language, label]);

  useEffect(() => {
    editor.current?.requestMeasure();
  }, [zoom]);

  return <div className="code-preview" ref={container} style={{ fontSize: `${zoom}%` }} />;
}
