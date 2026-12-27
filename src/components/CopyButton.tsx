import { Check, ChevronDown, Copy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EXPORT_FORMATS, type ExportFormat } from '../lib/export';
import { cx } from '../lib/ui';
import { useDismiss } from '../lib/useDismiss';
import { useApp } from '../store/app';

/** Copies text to the clipboard; `copied` is true for a moment after it worked, a toast says when it did not. */
export function useCopy(): { copied: boolean; copy: (text: string) => Promise<void> } {
  const toast = useApp((s) => s.toast);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1500);
      } catch {
        toast('Could not copy to the clipboard.', 'error');
      }
    },
    [toast],
  );
  return { copied, copy };
}

/** Copy icon that turns into a check mark. `text` runs on the click, so a big text is only built when needed.
 *  `title` is a shorter tooltip; screen readers still get `label`. */
export default function CopyButton({ text, label, title = label, className, testId, disabled }: { text: () => string; label: string; title?: string; className?: string; testId?: string; disabled?: boolean }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className={cx('icon-btn h-6 w-6 shrink-0', className, copied && '!opacity-100')} onClick={() => copy(text())} disabled={disabled} title={copied ? 'Copied' : title} aria-label={label} data-testid={testId}>
      {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
    </button>
  );
}

/** "Copy" in the bottom bar of a table tab: a menu of formats that opens upwards. `what` says which rows are copied. */
export function CopyRowsMenu({ what, disabled, text }: { what: string; disabled: boolean; text: (format: ExportFormat) => string }) {
  const { copied, copy } = useCopy();
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** the press on the button closed the menu: its click must not open it again */
  const closedByPress = useRef(false);
  const close = useCallback(() => setAt(null), []);
  useDismiss(ref, close, !!at);
  return (
    <>
      <button
        ref={button}
        className={cx('btn btn-ghost h-7 gap-1 px-2', at && 'bg-surface-2')}
        onPointerDownCapture={() => (closedByPress.current = !!at)}
        onClick={() => {
          if (closedByPress.current) {
            closedByPress.current = false;
            return close();
          }
          const r = button.current!.getBoundingClientRect();
          setAt({ left: r.left, bottom: window.innerHeight - r.top + 4 });
        }}
        disabled={disabled}
        title={`Copy ${what} to the clipboard`}
        aria-label="Copy rows"
        data-testid="copy-rows"
      >
        {copied ? <Check size={13} className="text-success" /> : <Copy size={13} />} <span className="@max-[900px]:hidden">{copied ? 'Copied' : 'Copy'}</span> <ChevronDown size={11} />
      </button>
      {at &&
        createPortal(
          <div ref={ref} className="fade-in fixed z-50 w-52 rounded-lg border border-line-strong bg-surface-2 p-1 text-[12.5px] shadow-[var(--shadow)]" style={at} data-testid="copy-rows-menu">
            <div className="px-2.5 py-1 text-[11.5px] text-ink-3">Copy {what} as</div>
            {EXPORT_FORMATS.map((f) => (
              <button
                key={f.format}
                className="flex w-full rounded-md px-2.5 py-1.5 text-left hover:bg-surface-3"
                onClick={() => {
                  close();
                  copy(text(f.format));
                }}
              >
                {f.label}
              </button>
            ))}
          </div>,
          document.getElementById('portal') ?? document.body,
        )}
    </>
  );
}
