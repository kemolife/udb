import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter, lintGutter } from '@codemirror/lint';
import { EditorView } from '@codemirror/view';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { confirmDialog } from '../lib/api';
import { editorMode, prettyJson } from '../lib/fieldValues';
import { cx, MOD } from '../lib/ui';
import { useIsDark } from '../lib/useIsDark';

interface Props {
  /** column name and type, shown in the header */
  name: string;
  type: string;
  value: string;
  readOnly: boolean;
  /** why the value can't be changed, shown in place of Apply */
  readOnlyReason?: string;
  /** puts the text into the row; a message when the value is refused, and the editor stays open with the text */
  onApply: (text: string) => string | void;
  onClose: () => void;
}

/** A large editor for one value: text or JSON (highlighted, checked, formatted). Apply puts the text into the row as an unsaved change. */
export default function ValueEditor({ name, type, value, readOnly, readOnlyReason, onApply, onClose }: Props) {
  const isDark = useIsDark();
  const ref = useRef<ReactCodeMirrorRef>(null);
  const [text, setTextState] = useState(value);
  const [mode, setMode] = useState(() => editorMode(type, value));
  const [wrap, setWrap] = useState(true);
  const [refused, setRefused] = useState<string | null>(null);
  /** a new text clears the reason the last Apply was refused */
  const setText = useCallback((t: string) => {
    setTextState(t);
    setRefused(null);
  }, []);
  const dirty = text !== value;
  /** what the JSON linter found, and in which text: the status line shows it only while that is still the text */
  const [lint, setLint] = useState<{ text: string; error: string | null } | null>(null);
  const checked = lint !== null && lint.text === text ? lint : null;
  // the editor's linter is the one JSON parse: it runs a moment after typing stops, and reports here too
  const lintSource = useMemo(() => {
    const parse = jsonParseLinter();
    return (view: EditorView) => {
      const found = parse(view);
      setLint({ text: view.state.doc.toString(), error: found[0]?.message ?? null });
      return found;
    };
  }, []);

  // the latest state for the key handler, which is added once
  const state = useRef({ dirty, text, readOnly });
  useLayoutEffect(() => {
    state.current = { dirty, text, readOnly };
  });

  const apply = useCallback(() => {
    const s = state.current;
    if (s.readOnly) return;
    const message = s.dirty ? onApply(s.text) : undefined;
    if (message) setRefused(message);
    else onClose();
  }, [onApply, onClose]);

  const cancel = useCallback(async () => {
    if (state.current.dirty && !(await confirmDialog('Discard your changes to this value?', { title: 'Discard changes' }))) return;
    onClose();
  }, [onClose]);

  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const inDialog = (t: EventTarget | null) => t instanceof Node && !!dialog.current?.contains(t);
    // capture phase, so it runs before CodeMirror and before the app's own shortcuts
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'Enter')) {
        // ⌘↵ / ⌘S apply, before CodeMirror inserts a blank line (or the data tab saves to the database)
        e.preventDefault();
        e.stopPropagation();
        apply();
      } else if (!inDialog(e.target)) {
        // focus outside the dialog (the page, after a click on its header): the dialog is modal, so the
        // key goes nowhere else either (the data tab's ⌘R refresh, ⌘F filter)
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') void cancel();
      }
    };
    // inside the dialog: Escape after CodeMirror, which closes its search panel first; nothing reaches the app
    const onDialogKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        void cancel();
      }
    };
    // Tab past the last button (or anything else moving focus out) brings it back to the text
    const onFocus = (e: FocusEvent) => {
      if (!inDialog(e.target)) ref.current?.view?.focus();
    };
    const el = dialog.current;
    window.addEventListener('keydown', onKey, true);
    el?.addEventListener('keydown', onDialogKey);
    document.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      el?.removeEventListener('keydown', onDialogKey);
      document.removeEventListener('focusin', onFocus);
    };
  }, [apply, cancel]);

  useEffect(() => {
    const t = setTimeout(() => ref.current?.view?.focus(), 0);
    return () => clearTimeout(t);
  }, []);

  const extensions = useMemo(
    () => [...(mode === 'json' ? [json(), linter(lintSource, { delay: 300 }), lintGutter()] : []), ...(wrap ? [EditorView.lineWrapping] : [])],
    [mode, wrap, lintSource],
  );

  const lines = text === '' ? 0 : text.split('\n').length;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/25 p-6 backdrop-blur-[2px]" onMouseDown={() => void cancel()}>
      <div
        className="fade-in flex h-[min(720px,88vh)] w-[min(960px,94vw)] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow)]"
        ref={dialog}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Edit ${name}`}
        data-testid="value-editor"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <span className="mono text-[13px] font-semibold text-ink">{name}</span>
            <span className="mono ml-2 text-[11px] text-ink-3">{type}</span>
          </div>
          <div className="flex rounded-md border border-line p-0.5 text-[11.5px]" role="group" aria-label="Show as">
            {(['text', 'json'] as const).map((m) => (
              <button
                key={m}
                className={cx('rounded px-2 py-0.5', mode === m ? 'bg-surface-3 text-ink' : 'text-ink-3 hover:text-ink')}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                data-testid={`value-mode-${m}`}
              >
                {m === 'json' ? 'JSON' : 'Text'}
              </button>
            ))}
          </div>
          <button className={cx('btn h-7 text-[11.5px]', wrap && '!bg-surface-3')} aria-pressed={wrap} onClick={() => setWrap(!wrap)} title="Wrap long lines">
            Wrap
          </button>
          {mode === 'json' && !readOnly && (
            <button
              className="btn h-7 text-[11.5px]"
              // indented only on click, so typing never stringifies the whole value
              disabled={checked?.error !== null || !/^\s*[[{]/.test(text)}
              onClick={() => {
                const pretty = prettyJson(text);
                if (pretty !== null && pretty !== text) setText(pretty);
              }}
              title="Indent the JSON"
              data-testid="value-format"
            >
              Format
            </button>
          )}
          <button className="icon-btn" onClick={() => void cancel()} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <div className="min-h-0 flex-1" data-testid="value-editor-text">
          <CodeMirror
            ref={ref}
            value={text}
            height="100%"
            className="h-full text-[12.5px]"
            theme={isDark ? 'dark' : 'light'}
            extensions={extensions}
            editable={!readOnly}
            readOnly={readOnly}
            onChange={setText}
            basicSetup={{ foldGutter: mode === 'json', highlightActiveLineGutter: true, autocompletion: false }}
          />
        </div>

        <div className="flex items-center gap-3 border-t border-line px-4 py-2.5 text-[11.5px]">
          <div className="min-w-0 flex-1 truncate text-ink-3" data-testid="value-status">
            {lines} {lines === 1 ? 'line' : 'lines'} · {text.length} {text.length === 1 ? 'character' : 'characters'}
            {mode === 'json' && text.trim() !== '' && checked && (checked.error ? <span className="ml-2 text-danger">{checked.error}</span> : <span> · valid JSON</span>)}
            {refused && <span className="ml-2 text-danger" data-testid="value-refused">{refused}</span>}
          </div>
          {readOnly ? (
            <>
              <span className="text-ink-3">{readOnlyReason ?? 'Read only'}</span>
              <button className="btn btn-primary" onClick={onClose}>
                Close
              </button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => void cancel()}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={apply} disabled={!dirty} title={`Apply to the row; Save in the panel writes it (${MOD}↵)`} data-testid="value-apply">
                Apply <span className="opacity-70">{MOD}↵</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
