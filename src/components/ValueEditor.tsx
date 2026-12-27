import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter, lintGutter } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import CodeMirror, { ExternalChange, type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { confirmDialog } from '../lib/api';
import { editorMode, isJsonContainer, jsonError, lineBreaks, needsValidJson, prettyJson, sameCell } from '../lib/fieldValues';
import { isSqlExpr, type Cell, type Engine, type SqlExpr } from '../lib/types';
import { cx, MOD } from '../lib/ui';
import { useDismiss } from '../lib/useDismiss';
import { useIsDark } from '../lib/useIsDark';
import CopyButton from './CopyButton';

interface Props {
  /** column name and type, shown in the header */
  name: string;
  type: string;
  engine: Engine;
  /** the cell when the editor opens; it is compared with this, so a refresh of the row meanwhile changes nothing */
  value: Cell;
  /** whether the column takes NULL: the editor then offers it */
  nullable: boolean;
  readOnly: boolean;
  /** why the value can't be changed, shown in place of Apply */
  readOnlyReason?: string;
  /** the new value, only when it differs from `value`; the caller adds it to the row as an unsaved change */
  onApply: (value: Cell) => void;
  onClose: () => void;
}

/** NULL or an SQL expression (DEFAULT, CURRENT_TIMESTAMP) in place of text */
type Special = { cell: null | SqlExpr };

const specialOf = (v: Cell): Special | null => (v === null || isSqlExpr(v) ? { cell: v } : null);

const labelOf = (s: Special) => (s.cell === null ? 'NULL' : s.cell.$expr);

/** A large editor for one value: text or JSON (highlighted, checked, formatted). Apply puts the value into the row as an unsaved change. */
export default function ValueEditor({ name, type, engine, value, nullable, readOnly, readOnlyReason, onApply, onClose }: Props) {
  const isDark = useIsDark();
  const ref = useRef<ReactCodeMirrorRef>(null);
  const [initial] = useState(value);
  const [breaks] = useState(() => (specialOf(initial) ? 'lf' : lineBreaks(String(initial))));
  // CodeMirror turns every line break into \n; `output` has the value's own ones again
  const [text, setText] = useState(() => (specialOf(initial) ? '' : breaks === 'crlf' ? String(initial).replace(/\r\n/g, '\n') : String(initial)));
  const output = breaks === 'crlf' ? text.replace(/\n/g, '\r\n') : text;
  // NULL or an expression, shown as its pressed button. The text is kept meanwhile, so turning it off brings it back.
  const [special, setSpecial] = useState(() => specialOf(initial));
  const shown = special ? '' : text;
  const [mode, setMode] = useState(() => editorMode(type, text, engine));
  const [wrap, setWrap] = useState(true);
  const result: Cell = special ? special.cell : output;
  const dirty = !sameCell(result, initial);
  const specialLabel = special ? labelOf(special) : null;
  // the buttons: the expression the cell opened with, and NULL
  const opened = specialOf(initial);
  const specials: Special[] = [...(opened && opened.cell !== null ? [opened] : []), ...(opened?.cell === null || (nullable && !readOnly) ? [{ cell: null }] : [])];
  // the column refuses anything but JSON, also when it is shown as text
  const strict = needsValidJson(type, engine);
  const checked = !special && (strict || mode === 'json');
  // parsing a large document takes a while: only when the text changes
  const error = useMemo(() => (!checked ? null : strict && !text.trim() ? 'Empty text is not valid JSON' : jsonError(text)), [checked, strict, text]);
  const invalid = strict && error !== null;
  const canFormat = !special && error === null && isJsonContainer(text);
  // Changes the shown text at once. Left to CodeMirror's `value` prop it waits for a pause in typing, and a click on
  // NULL and back within that pause would leave the editor empty.
  const show = (next: string) => {
    const view = ref.current?.view;
    if (view && view.state.doc.toString() !== next) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, annotations: ExternalChange.of(true) });
  };
  const format = () => {
    const pretty = prettyJson(text);
    if (pretty === null) return;
    show(pretty);
    setText(pretty);
  };

  // the latest state for the key handler, which is added once
  const state = useRef({ dirty, result, readOnly, invalid });
  state.current = { dirty, result, readOnly, invalid };

  const apply = useCallback(() => {
    const s = state.current;
    if (s.readOnly) return;
    if (s.dirty && s.invalid) return;
    if (s.dirty) onApply(s.result);
    onClose();
  }, [onApply, onClose]);

  const cancel = useCallback(async () => {
    if (state.current.dirty && !(await confirmDialog('Discard your changes to this value?', { title: 'Discard changes' }))) return;
    onClose();
  }, [onClose]);

  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // ⌘↵ / ⌘S apply: capture phase, before CodeMirror inserts a blank line (or the tab saves to the database)
    const onWindowKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      // some webviews reload the page on this key
      if (mod && e.key.toLowerCase() === 'r') e.preventDefault();
      if (mod && (e.key === 's' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        apply();
      } else if (e.key !== 'Escape' && !dialog.current?.contains(e.target as Node)) {
        // the focus is outside after a click on the header: the app's shortcuts (⌘R refresh, ⌘⌫ delete row) stay
        // off here too. Escape goes on to useDismiss below.
        e.stopPropagation();
      }
    };
    // Escape after CodeMirror, which closes its search panel first; nothing typed here reaches the
    // app's own shortcuts (the data tab's ⌘R refresh, ⌘F filter, ⌘S save)
    const onDialogKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        void cancel();
      }
    };
    const el = dialog.current;
    window.addEventListener('keydown', onWindowKey, true);
    el?.addEventListener('keydown', onDialogKey);
    return () => {
      window.removeEventListener('keydown', onWindowKey, true);
      el?.removeEventListener('keydown', onDialogKey);
    };
  }, [apply, cancel]);

  // Escape with the focus outside the dialog (after a click on its header); on the popup stack, so a popup under
  // the editor doesn't close too. Clicks outside go to the backdrop below, and switching apps keeps it open.
  useDismiss(dialog, (reason) => {
    if (reason === 'escape') void cancel();
  }, true, false);

  const toggle = (s: Special) => {
    const next = special && sameCell(special.cell, s.cell) ? null : s;
    show(next ? '' : text);
    setSpecial(next);
    ref.current?.view?.focus();
  };

  useEffect(() => {
    const t = setTimeout(() => ref.current?.view?.focus(), 0);
    return () => clearTimeout(t);
  }, []);

  const extensions = useMemo(
    () => [...(mode === 'json' ? [json(), linter(jsonParseLinter(), { delay: 300 }), lintGutter()] : []), ...(wrap ? [EditorView.lineWrapping] : []), ...(breaks === 'mixed' ? [EditorState.lineSeparator.of('\n')] : [])],
    [mode, wrap, breaks],
  );

  const lines = shown === '' ? 0 : shown.split('\n').length;

  return createPortal(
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
          {specials.map((s) => {
            const on = !!special && sameCell(special.cell, s.cell);
            return (
              <button
                key={labelOf(s)}
                className={cx('btn mono h-7 text-[11px]', on && '!bg-surface-3')}
                aria-pressed={on}
                disabled={readOnly}
                onClick={() => toggle(s)}
                title={on ? 'Use the text instead: empty text is an empty string' : `Set ${labelOf(s)}`}
                data-testid={s.cell === null ? 'value-null' : 'value-expr'}
              >
                {labelOf(s)}
              </button>
            );
          })}
          <button className={cx('btn h-7 text-[11.5px]', wrap && '!bg-surface-3')} aria-pressed={wrap} onClick={() => setWrap(!wrap)} title="Wrap long lines">
            Wrap
          </button>
          {mode === 'json' && !readOnly && (
            <button className="btn h-7 text-[11.5px]" disabled={!canFormat} onClick={format} title="Indent the JSON" data-testid="value-format">
              Format
            </button>
          )}
          <CopyButton text={() => output} label="Copy value" className="disabled:opacity-40" disabled={!!special} testId="value-copy" />
          <button className="icon-btn" onClick={() => void cancel()} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <div className="min-h-0 flex-1" data-testid="value-editor-text">
          <CodeMirror
            ref={ref}
            value={shown}
            height="100%"
            className="h-full text-[12.5px]"
            theme={isDark ? 'dark' : 'light'}
            extensions={extensions}
            editable={!readOnly}
            readOnly={readOnly}
            placeholder={specialLabel ?? undefined}
            onChange={(v) => {
              setText(v);
              setSpecial(null);
            }}
            basicSetup={{ foldGutter: mode === 'json', highlightActiveLineGutter: true, autocompletion: false }}
          />
        </div>

        <div className="flex items-center gap-3 border-t border-line px-4 py-2.5 text-[11.5px]">
          <div className="min-w-0 flex-1 truncate text-ink-3" data-testid="value-status">
            {lines} {lines === 1 ? 'line' : 'lines'} · {special ? 0 : output.length} {!special && output.length === 1 ? 'character' : 'characters'}
            {error ? <span className="ml-2 text-danger">{error}</span> : checked && text.trim() !== '' && <span> · valid JSON</span>}
          </div>
          {readOnly ? (
            <>
              <span className="text-ink-3">{readOnlyReason ?? 'Read only'}</span>
              <button className="btn btn-primary" onClick={() => void cancel()}>
                Close
              </button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => void cancel()}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={apply} disabled={!dirty || invalid} title={invalid ? 'The column only takes valid JSON' : `Apply to the row; Save in the panel writes it (${MOD}↵)`} data-testid="value-apply">
                Apply <span className="opacity-70">{MOD}↵</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.getElementById('portal') ?? document.body,
  );
}
