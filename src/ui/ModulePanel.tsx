import type { ReactNode } from 'react';

export function ModulePanel({ titleId, title, description, status, busy, children }: {
  titleId: string;
  title: string;
  description: string;
  status?: ReactNode;
  busy?: boolean;
  children: ReactNode;
}) {
  return <section className="module-panel" aria-labelledby={titleId} aria-busy={busy}>
    <header className="module-heading">
      <div>
        <h1 id={titleId}>{title}</h1>
        <p>{description}</p>
      </div>
      {status}
    </header>
    {children}
  </section>;
}
