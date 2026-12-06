import { useRef, useState } from 'react';
import { explain, snippetDestinations } from '../adapters/pptb';
import type { Pptb, SnippetKind } from '../adapters/pptb';

export function SnippetActions({ snippet, projectPath, filename, label, host }: {
  snippet: string;
  projectPath: string;
  filename: string;
  label: SnippetKind;
  host: Pick<Pptb, 'copy' | 'save'>;
}) {
  const [status, setStatus] = useState<{ snippet: string; message: string }>();
  const [saving, setSaving] = useState(false);
  const [customFilename, setCustomFilename] = useState<string>();
  const { directory, extension } = snippetDestinations[label];
  const input = customFilename ?? filename.slice(0, -(extension.length + 1));
  const stem = input.trim().replace(new RegExp(`\\.${extension}$`, 'i'), '');
  const validFilename = /^[a-z0-9_-]+$/i.test(stem);
  const saveInProgress = useRef(false);

  async function copySnippet() {
    try {
      await host.copy(snippet);
      setStatus({ snippet, message: `${label.charAt(0).toUpperCase() + label.slice(1)} copied.` });
    } catch (error) {
      setStatus({ snippet, message: `Could not copy the ${label}. ${explain(error)}` });
    }
  }

  async function saveSnippet() {
    if (!host.save || !snippet || !validFilename || saveInProgress.current) return;
    saveInProgress.current = true;
    setSaving(true);
    setStatus(undefined);
    try {
      const path = await host.save(projectPath, `${stem}.${extension}`, snippet, label);
      setStatus({ snippet, message: `Saved to ${path}.` });
    } catch (error) {
      setStatus({ snippet, message: `Could not save the ${label}. ${explain(error)}` });
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }

  return <>
    <div className="snippet-export">
      <label className="snippet-filename">File name ({extension.toUpperCase()})
        <input value={input} disabled={saving || !host.save} onChange={event => {
          setCustomFilename(event.target.value);
          setStatus(undefined);
        }} />
      </label>
      <div className="actions">
        <button className="primary" disabled={!snippet || saving} onClick={() => void copySnippet()}>Copy {label}</button>
        <button disabled={!snippet || !host.save || !validFilename || saving}
          title={host.save ? `Save to src/${directory}`
            : 'This Toolbox host does not support saving files.'}
          onClick={() => void saveSnippet()}>{saving ? 'Saving…' : `Save ${label}`}</button>
      </div>
    </div>
    {!validFilename && <p role="status">Use letters, numbers, hyphens, or underscores in the file name.</p>}
    {status?.snippet === snippet && <p role="status">{status.message}</p>}
  </>;
}
