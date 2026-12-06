import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import usage from '../../docs/usage.md?raw';

const headings = {
  explorer: 'Data Source Explorer',
  inspector: 'Project Inspector',
  drift: 'Schema Drift Checker',
  query: 'Query Builder',
  component: 'React Component Generator',
  mock: 'Mock Data Generator',
} as const;

export type StudioModule = keyof typeof headings;

const guideUrl = 'https://github.com/OliverFlint/code-apps-studio/blob/master/docs/usage.md';
const sections = new Map(usage.split(/^## /m).slice(1).map(section => {
  const [title] = section.split(/\r?\n/, 1);
  return [title.toLowerCase().replaceAll(' ', '-'), {
    title,
    content: section.slice(title.length).trim(),
  }];
}));

export function ModuleHelp({ module }: { module: StudioModule }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [linkedSection, setLinkedSection] = useState<string>();
  const title = headings[module];
  const anchor = title.toLowerCase().replaceAll(' ', '-');
  const activeAnchor = linkedSection ?? anchor;
  const section = sections.get(activeAnchor);
  const href = `${guideUrl}#${anchor}`;

  useEffect(() => {
    if (!dialog.current?.open) return;
    dialog.current.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [activeAnchor]);

  return <div className="module-help">
    <a href={href} aria-label={`Help for ${title}`} aria-haspopup={section ? 'dialog' : undefined}
      onClick={event => {
        if (!section || !dialog.current || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setLinkedSection(undefined);
        dialog.current.showModal();
      }}>Help</a>
    {section && <dialog className="module-help-dialog" ref={dialog} aria-labelledby="module-help-title">
      <header>
        <h2 id="module-help-title" ref={heading} tabIndex={-1}>{linkedSection ? section.title : `${title} help`}</h2>
        <div className="actions">
          {linkedSection && <button onClick={() => setLinkedSection(undefined)}>Back to module help</button>}
          <form method="dialog"><button>Close</button></form>
        </div>
      </header>
      <div className="module-help-content">
        <Markdown skipHtml components={{
          a: ({ href: link, children }) => {
            const localAnchor = link?.startsWith('#') ? link.slice(1) : undefined;
            if (localAnchor && sections.has(localAnchor)) {
              return <a href={`${guideUrl}${link}`} onClick={event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                setLinkedSection(localAnchor);
              }}>{children}</a>;
            }
            return <a href={link} target="_blank" rel="noreferrer">{children}</a>;
          },
        }}>{section.content}</Markdown>
        <p><a href={`${guideUrl}#${activeAnchor}`} target="_blank" rel="noreferrer">View this section on GitHub</a></p>
      </div>
    </dialog>}
  </div>;
}
