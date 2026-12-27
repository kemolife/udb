import { installCli } from '../lib/cliInstall';
import { ArrowLeft, ChevronRight, Database, FolderInput, FolderPlus, Loader2, MoreHorizontal, Pencil, Plus, Search, ShieldAlert, Trash2, Terminal } from 'lucide-react';
import { tlsWarning } from '../lib/tls';
import { defaultPort, engineLabel, isServer } from '../lib/engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import AppearanceSwitches from './Appearance';
import { useDismiss } from '../lib/useDismiss';
import { pointAnchor, useMenuPlacement, type Anchor } from '../lib/menuPlacement';
import { confirmDialog } from '../lib/api';
import { ENV_ORDER, groupByProject, moveNextTo, orderConnections, orderProjects, projectBadge, projectColor, relativeTime, sameProject, withEmptyProjects, type ProjectInfo } from '../lib/projects';
import type { ConnectionConfig } from '../lib/types';
import { ENV_LABEL, MOD, cx, envColor } from '../lib/ui';
import { useApp, useProjects } from '../store/app';

const ENGINE_BADGE: Record<ConnectionConfig['engine'], { color: string; text: string }> = {
  mysql: { color: '#3b72c4', text: 'My' },
  postgres: { color: 'var(--engine-pg)', text: 'Pg' },
  sqlite: { color: '#3f8a5c', text: 'Lite' },
};

export function EngineBadge({ engine, size = 36 }: { engine: ConnectionConfig['engine']; size?: number }) {
  const badge = ENGINE_BADGE[engine];
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-[10px] font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.33,
        background: `color-mix(in srgb, ${badge.color} 14%, transparent)`,
        color: badge.color,
      }}
      aria-label={engineLabel(engine)}
    >
      {badge.text}
    </div>
  );
}

export function EnvTag({ env }: { env: ConnectionConfig['environment'] }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{
        color: envColor(env),
        background: `color-mix(in srgb, ${envColor(env)} 12%, transparent)`,
      }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: envColor(env) }} />
      {ENV_LABEL[env]}
    </span>
  );
}

export function connectionSubtitle(c: ConnectionConfig): string {
  if (!isServer(c.engine)) return c.filePath || 'No file';
  const host = `${c.host || '127.0.0.1'}:${c.port || defaultPort(c.engine)}`;
  return [c.user ? `${c.user}@${host}` : host, c.database].filter(Boolean).join(' / ');
}

/** The parts of a connection worth seeing first: where it goes (host or file), then who and which database */
function connectionParts(c: ConnectionConfig): { main: string; rest: string[] } {
  if (!isServer(c.engine)) {
    const path = c.filePath || 'No file';
    const file = path.split('/').pop() ?? path;
    return { main: file, rest: [path.slice(0, Math.max(0, path.length - file.length - 1)) || '/'] };
  }
  return { main: `${c.host || '127.0.0.1'}:${c.port || defaultPort(c.engine)}`, rest: [c.user ?? '', c.database ?? ''].filter(Boolean) };
}

export default function StartScreen({ embedded = false }: { embedded?: boolean }) {
  const connections = useApp((s) => s.connections);
  const connecting = useApp((s) => s.connecting);
  const connect = useApp((s) => s.connect);
  const setEditing = useApp((s) => s.setEditing);
  const toast = useApp((s) => s.toast);
  const [query, setQuery] = useState('');
  const projects = useProjects();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return connections.filter((c) => !q || `${c.name} ${projects.get(c.id)?.name ?? ''} ${connectionSubtitle(c)}`.toLowerCase().includes(q));
  }, [connections, query, projects]);
  const savedProjects = useApp((s) => s.savedProjects);
  const projectOrder = useApp((s) => s.projectOrder);
  const connectionOrder = useApp((s) => s.connectionOrder);
  // grouped by project: the one set on the connection, or a guess from names and databases; saved projects show even when empty.
  // In the order the user dragged them into. Ordered before the search filters: a hidden item keeps its place.
  const allGroups = useMemo(
    () =>
      orderProjects(withEmptyProjects(groupByProject(connections.map((c) => ({ c, group: projects.get(c.id)?.name ?? null }))), savedProjects), projectOrder).map((g) => ({
        group: g.group,
        items: orderConnections(g.items.map(({ c }) => c), connectionOrder),
      })),
    [connections, projects, savedProjects, projectOrder, connectionOrder],
  );
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allGroups;
    const found = new Set(filtered.map((c) => c.id));
    // while searching, an empty project shows only when its name matches
    return allGroups.map((g) => ({ ...g, items: g.items.filter((c) => found.has(c.id)) })).filter((g) => g.items.length > 0 || g.group?.toLowerCase().includes(q));
  }, [allGroups, filtered, query]);
  // a project or connection being dragged: mouse events, because the window's file drop handler takes HTML drag and drop
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  /** what is under the pointer: the place a drop would put the dragged project or connection */
  const dropTarget = (kind: CardDrag['kind'], id: string, x: number, y: number): DropTarget | null => {
    const el = document.elementFromPoint(x, y);
    const section = el?.closest<HTMLElement>('[data-project]');
    if (!section) return null;
    const project = section.dataset.project || null;
    if (kind === 'project') {
      // connections without a project stay last
      if (!project || sameProject(project, id)) return null;
      const r = section.getBoundingClientRect();
      return { kind: 'project', name: project, before: y < r.top + r.height / 2 };
    }
    const row = el?.closest<HTMLElement>('[data-connection-id]');
    if (row && row.dataset.connectionId !== id) {
      const r = row.getBoundingClientRect();
      return { kind: 'row', id: row.dataset.connectionId!, before: y < r.top + r.height / 2 };
    }
    // anywhere else on another project's card: into that project
    const from = projects.get(id)?.name ?? null;
    if (row || project === from || sameProject(project, from)) return null;
    return { kind: 'into', project };
  };
  /** ends the drag in progress without a drop */
  const cancelDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelDrag.current?.(), []);
  const startDrag = (kind: CardDrag['kind'], id: string, label: string, e: React.MouseEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('button, input, textarea, a')) return;
    cancelDrag.current?.();
    let x = e.clientX;
    let y = e.clientY;
    const [sx, sy] = [x, y];
    let moved = false;
    let frame = 0;
    let target: DropTarget | null = null;
    const update = () => {
      target = dropTarget(kind, id, x, y);
      setDrag({ kind, id, label, x, y, target });
    };
    // near the top or bottom edge the list scrolls, also while the pointer holds still
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      const list = scroller.current;
      const box = list?.getBoundingClientRect();
      if (!list || !box) return;
      const step = y < box.top + 40 ? -8 : y > box.bottom - 40 ? 8 : 0;
      const was = list.scrollTop;
      if (step) list.scrollTop += step;
      // another row is under the pointer now
      if (list.scrollTop !== was) update();
    };
    const onMove = (ev: MouseEvent) => {
      // the button was released where the window did not see it
      if (ev.buttons === 0) return end();
      x = ev.clientX;
      y = ev.clientY;
      if (!moved) {
        if (Math.hypot(x - sx, y - sy) < 5) return;
        moved = true;
        document.body.style.userSelect = 'none';
        window.getSelection()?.removeAllRanges();
        frame = requestAnimationFrame(scroll);
      }
      update();
    };
    /** every way a drag ends goes through here: a drop, Escape, another app, a missed release, the screen closing */
    const end = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(frame);
      if (moved) document.body.style.userSelect = '';
      cancelDrag.current = null;
      setDrag(null);
    };
    const cancel = () => {
      end();
      if (moved) swallowNextRelease();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !moved) return;
      ev.preventDefault();
      ev.stopPropagation();
      cancel();
    };
    const onUp = () => {
      end();
      if (!moved) return;
      swallowClick();
      if (target?.kind === 'project') moveProject(id, target.name, target.before);
      else if (target?.kind === 'row') void moveConnection(id, target.id, target.before);
      else if (target?.kind === 'into') void useApp.getState().setProject([id], target.project);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', onKey, true);
    cancelDrag.current = end;
  };
  const moveProject = (name: string, target: string, before: boolean) =>
    useApp.getState().setProjectOrder(moveNextTo(allGroups.flatMap((g) => (g.group ? [g.group] : [])), name, target, before));
  /** puts a connection next to another one; into that one's project first when it is in another */
  const moveConnection = async (id: string, target: string, before: boolean) => {
    const to = projects.get(target)?.name ?? null;
    const from = projects.get(id)?.name ?? null;
    if (!(to === from || sameProject(to, from)) && !(await useApp.getState().setProject([id], to))) return;
    // only this project's order is saved: the connections of the others keep their default places
    const inProject = allGroups.find((g) => g.items.some((c) => c.id === target))?.items.map((c) => c.id) ?? [];
    const list = moveNextTo([...inProject.filter((c) => c !== id), id], id, target, before);
    const { connectionOrder: saved, setConnectionOrder } = useApp.getState();
    setConnectionOrder([...saved.filter((c) => !list.includes(c)), ...list]);
  };
  const lastUsed = useApp((s) => s.lastUsed);
  // the most recently opened connection gets the dark Connect button
  const recentId = useMemo(
    () =>
      Object.entries(lastUsed)
        .filter(([id]) => connections.some((c) => c.id === id))
        .sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    [lastUsed, connections],
  );
  // folded projects, remembered on this Mac
  const [closed, setClosed] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('rowline.closedProjects') ?? '{}') as Record<string, boolean>;
    } catch {
      return {};
    }
  });
  const toggleGroup = (key: string) =>
    setClosed((c) => {
      const next = { ...c, [key]: !c[key] };
      try {
        localStorage.setItem('rowline.closedProjects', JSON.stringify(next));
      } catch {
        /* storage not available */
      }
      return next;
    });
  const [newProject, setNewProject] = useState(false);

  /** `group`: the project the new connection goes in */
  const newConnection = (group?: string) =>
    setEditing({
      ...(group ? { group } : {}),
      id: '',
      name: '',
      engine: 'mysql',
      environment: 'local',
      host: '127.0.0.1',
      port: 3306,
      user: 'root',
      database: '',
    });

  const remove = async (c: ConnectionConfig) => {
    if (!(await confirmDialog(`Delete connection "${c.name}"? The saved password is removed too.`, { danger: true }))) return;
    try {
      // an open connection is closed first; the user may keep it open (unsaved changes), then nothing is deleted
      await useApp.getState().deleteConnection(c.id);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };


  return (
    <div className="flex h-full flex-col">
      <div className="drag flex h-11 shrink-0 items-center px-2" data-tauri-drag-region>
        {embedded && (
          <button className="btn btn-ghost no-drag h-7" onClick={() => useApp.getState().showLauncher(false)} data-testid="launcher-back">
            <ArrowLeft size={14} /> Back
          </button>
        )}
      </div>
      <div ref={scroller} className={cx('flex min-h-0 flex-1 justify-center overflow-y-auto px-8 pb-16', drag && 'cursor-grabbing')}>
        <div className="w-full max-w-[880px] pt-10">
          <div className="mb-10 flex items-end justify-between gap-6">
            <div>
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-text">
                <Database size={20} />
              </div>
              <h1 className="text-[26px] font-semibold tracking-tight text-ink">uDB</h1>
              <p className="mt-1 text-[13.5px] text-ink-2">Open a connection to start browsing and querying.</p>
            </div>
            <div className="flex gap-2">
              <button className="btn h-9 px-3.5" onClick={() => setNewProject(true)} data-testid="new-project">
                <FolderPlus size={15} /> New project
              </button>
              <button className="btn btn-primary h-9 px-4" onClick={() => newConnection()}>
                <Plus size={15} /> New connection
              </button>
            </div>
          </div>
          {newProject && <NewProjectDialog connections={connections} projects={projects} onClose={() => setNewProject(false)} />}

          {connections.length > 0 && (
            <div className="relative mb-4">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11.5px] text-ink-3">{MOD}K</span>
              <input
                className="field h-10 pl-9 pr-12"
                placeholder="Search connections"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filtered[0]) connect(filtered[0].id);
                  else if (e.key === 'Escape') {
                    e.stopPropagation();
                    if (query) setQuery('');
                    else e.currentTarget.blur();
                  }
                }}
              />
            </div>
          )}

          {connections.length === 0 && savedProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong px-8 py-16 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-surface-2 text-ink-2">
                <Database size={20} />
              </div>
              <div className="text-[15px] font-medium">No connections yet</div>
              <p className="mx-auto mt-1 max-w-sm text-ink-2">Add a MySQL or PostgreSQL server, or open a SQLite file. Passwords stay on this Mac, in a file only your user can read.</p>
              <button className="btn btn-primary mt-5 h-9 px-4" onClick={() => newConnection()}>
                <Plus size={15} /> New connection
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <ProjectCard
                  key={g.group ?? ''}
                  name={g.group}
                  auto={!!g.group && g.items.length > 0 && g.items.every((c) => !c.group?.trim())}
                  items={g.items}
                  open={!!query.trim() || !closed[g.group ?? '']}
                  onToggle={() => toggleGroup(g.group ?? '')}
                  recentId={recentId}
                  connecting={connecting}
                  onConnect={connect}
                  onEdit={(c) => setEditing({ ...c })}
                  onDelete={remove}
                  drag={drag}
                  onStartDrag={startDrag}
                  onAddConnection={g.group ? () => newConnection(g.group!) : undefined}
                  showUngroupedHint={!g.group && groups.length > 1}
                />
              ))}
              {groups.length === 0 && <div className="rounded-xl border border-dashed border-line-strong p-10 text-center text-ink-3">No connection matches “{query}”.</div>}
            </div>
          )}
          {drag &&
            createPortal(
              <div
                className="pointer-events-none fixed z-50 flex items-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-2.5 py-1 text-[12.5px] font-medium text-ink shadow-[var(--shadow)]"
                style={{ left: drag.x + 14, top: drag.y + 10 }}
                data-testid="drag-ghost"
              >
                {drag.label}
              </div>,
              document.getElementById('portal') ?? document.body,
            )}
        </div>
      </div>
      <div className="flex h-10 shrink-0 items-center justify-between border-t border-line px-4 text-[11.5px] text-ink-3">
        <span>MySQL · PostgreSQL · SQLite</span>
        <div className="flex-1" />
        <button className="btn btn-ghost h-7" onClick={installCli} title="Put the udb command in ~/.local/bin: agents can run read-only queries on open connections" data-testid="install-cli">
          <Terminal size={14} /> Command line
        </button>
        <AppearanceSwitches />
      </div>
    </div>
  );
}

function ProjectCard({
  name,
  auto,
  items,
  open,
  onToggle,
  recentId,
  connecting,
  onConnect,
  onEdit,
  onDelete,
  drag,
  onStartDrag,
  onAddConnection,
  showUngroupedHint,
}: {
  /** null: connections without a project */
  name: string | null;
  auto: boolean;
  items: ConnectionConfig[];
  open: boolean;
  onToggle: () => void;
  recentId: string | null;
  connecting: string | null;
  onConnect: (id: string) => void;
  onEdit: (c: ConnectionConfig) => void;
  onDelete: (c: ConnectionConfig) => void;
  /** the project or connection being dragged on the start screen, and where it would land */
  drag: CardDrag | null;
  onStartDrag: (kind: CardDrag['kind'], id: string, label: string, e: React.MouseEvent) => void;
  /** new connection in this project */
  onAddConnection?: () => void;
  showUngroupedHint: boolean;
}) {
  const lastUsed = useApp((s) => s.lastUsed);
  // the open menu: a connection's (its id) or the project's ('__project'). Both are drawn in the portal,
  // so the card (overflow hidden) cannot cut them off; they open above their button when there is no room below.
  const [menu, setMenu] = useState<{ id: string; anchor: Anchor; align: 'left' | 'right' } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useDismiss(menuRef, closeMenu, !!menu);
  const menuStyle = useMenuPlacement(menuRef, menu?.anchor ?? null, menu?.align ?? 'right', closeMenu);
  /** opens a menu under a ⋯ button, right edges lined up */
  const openMenuAt = (id: string, button: Element) => setMenu({ id, anchor: button.getBoundingClientRect(), align: 'right' });
  // where a dragged project or connection would land: a line above or below this card or one of its connections,
  // or the whole card (into this project)
  const target = drag?.target;
  const projectMark = target?.kind === 'project' && sameProject(target.name, name) ? (target.before ? 'before' : 'after') : null;
  const rowMark = target?.kind === 'row' ? target : null;
  const over = target?.kind === 'into' && target.project === name;
  const counts = new Map<string, number>();
  for (const c of items) counts.set(c.environment, (counts.get(c.environment) ?? 0) + 1);
  const color = name ? projectColor(name) : null;

  // rename in place: window.prompt shows nothing in the macOS app, so "Rename…" did nothing
  const [renaming, setRenaming] = useState<string | null>(null);
  const rename = () => {
    setMenu(null);
    setRenaming(name ?? '');
  };
  const finishRename = async (save: boolean) => {
    const next = renaming?.trim();
    setRenaming(null);
    if (!save || !next || next === name) return;
    // moves the connections too; onto a taken name it asks to merge
    await useApp.getState().renameProject(name!, next);
  };

  return (
    <section
      className={cx('overflow-hidden rounded-xl border bg-surface transition-shadow', over ? 'border-accent shadow-[0_0_0_3px_var(--accent-soft)]' : 'border-line')}
      style={projectMark ? { boxShadow: `0 ${projectMark === 'before' ? -3 : 3}px 0 0 var(--accent)` } : undefined}
      data-testid="project-group"
      data-project={name ?? ''}
      data-drop={projectMark ?? undefined}
    >
      <div
        className={cx('flex items-center gap-3 bg-surface-2/50 px-4 py-2.5 hover:bg-surface-2', !name ? 'cursor-default' : drag ? 'cursor-grabbing' : 'cursor-grab', open && 'border-b border-line', drag?.kind === 'project' && sameProject(drag.id, name) && 'opacity-50')}
        onClick={onToggle}
        data-testid="project-header"
        onMouseDown={name && renaming === null ? (e) => onStartDrag('project', name, name, e) : undefined}
        title={name ? 'Drag to change the order of the projects' : undefined}
      >
        <ChevronRight size={13} className={cx('shrink-0 text-ink-3 transition-transform', open && 'rotate-90')} />
        {name && color ? (
          <span
            className={cx('flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md text-[11px] font-bold', auto && 'border border-dashed')}
            style={auto ? { borderColor: color, color } : { background: color, color: '#fff' }}
            title={auto ? 'Guessed from the connection names or database' : undefined}
          >
            {projectBadge(name)}
          </span>
        ) : (
          <span className="h-[26px] w-[26px] shrink-0 rounded-md border-[1.5px] border-dashed border-line-strong" />
        )}
        {renaming !== null ? (
          <input
            className="field h-7 w-56 text-[14px] font-semibold"
            value={renaming}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setRenaming(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') finishRename(true);
              else if (e.key === 'Escape') finishRename(false);
            }}
            onBlur={() => finishRename(true)}
            aria-label="Project name"
            data-testid="project-rename"
          />
        ) : (
          <span className="truncate text-[14px] font-semibold text-ink" onDoubleClick={(e) => name && (e.stopPropagation(), rename())} title={name ? 'Double-click to rename' : undefined}>
            {name ?? 'No project'}
          </span>
        )}
        <span className="shrink-0 text-[12.5px] text-ink-3">
          {items.length} connection{items.length === 1 ? '' : 's'}
        </span>
        <div className="flex-1" />
        <div className="hidden shrink-0 items-center gap-3 sm:flex">
          {[...counts.entries()]
            .sort((a, b) => (ENV_ORDER[a[0]] ?? 9) - (ENV_ORDER[b[0]] ?? 9))
            .map(([env, n]) => (
              <span key={env} className="flex items-center gap-1.5 text-[12px] text-ink-2">
                <span className="h-[7px] w-[7px] rounded-full" style={{ background: envColor(env as ConnectionConfig['environment']) }} />
                {n} {ENV_LABEL[env as ConnectionConfig['environment']].toLowerCase()}
              </span>
            ))}
        </div>
        {name && (
          <div className="relative">
            <button
              className="icon-btn h-7 w-7"
              onClick={(e) => {
                e.stopPropagation();
                openMenuAt('__project', e.currentTarget);
              }}
              title="Project settings"
              aria-label="Project settings"
            >
              <MoreHorizontal size={15} />
            </button>
            {menu?.id === '__project' &&
              createPortal(
              <div
                ref={menuRef}
                className="fade-in fixed z-50 w-52 rounded-lg border border-line-strong bg-surface-2 p-1 text-[12.5px] shadow-[var(--shadow)]"
                style={menuStyle}
                onClick={(e) => e.stopPropagation()}
                data-testid="project-menu"
              >
                {auto && (
                  <button
                    className={MENU_ITEM}
                    onClick={() => (
                      setMenu(null),
                      useApp.getState().setProject(
                        items.map((c) => c.id),
                        name,
                      )
                    )}
                  >
                    Keep as project
                  </button>
                )}
                {onAddConnection && (
                  <button className={MENU_ITEM} onClick={() => (setMenu(null), onAddConnection())} data-testid="project-add-connection">
                    <Plus size={13} /> New connection here
                  </button>
                )}
                <button className={MENU_ITEM} onClick={rename}>
                  <Pencil size={13} /> Rename…
                </button>
                {!items.length && (
                  <button
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-danger hover:bg-danger-soft"
                    onClick={() => (setMenu(null), useApp.getState().deleteProject(name))}
                    data-testid="project-delete"
                  >
                    <Trash2 size={13} /> Delete project
                  </button>
                )}
                {!auto && items.length > 0 && (
                  <button
                    className={MENU_ITEM}
                    onClick={() => (
                      setMenu(null),
                      useApp.getState().setProject(
                        items.map((c) => c.id),
                        null,
                      )
                    )}
                  >
                    Ungroup connections
                  </button>
                )}
              </div>,
              document.getElementById('portal') ?? document.body,
            )}
          </div>
        )}
      </div>
      {open && (
        <div>
          {items.map((c, i) => {
            const parts = connectionParts(c);
            const recent = c.id === recentId;
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                onMouseDown={(e) => onStartDrag('connection', c.id, c.name, e)}
                data-connection-id={c.id}
                title="Drag to change the order, or into another project"
                data-drop={rowMark?.id === c.id ? (rowMark.before ? 'before' : 'after') : undefined}
                data-testid="connection-card"
                className={cx(
                  'group relative grid grid-cols-[32px_minmax(0,1fr)_auto_auto] items-center gap-3.5 py-3 pl-11 pr-4 hover:bg-surface-2/50',
                  drag ? 'cursor-grabbing' : 'cursor-grab',
                  i > 0 && 'border-t border-line',
                  (connecting === c.id || (drag?.kind === 'connection' && drag.id === c.id)) && 'opacity-50',
                )}
                style={(() => {
                  // the project's stripe on the left, and the line where a dragged connection would land
                  const shadows = [color && `inset 3px 0 0 ${auto ? `${color}80` : color}`, rowMark?.id === c.id && `inset 0 ${rowMark.before ? 2 : -2}px 0 0 var(--accent)`].filter(Boolean);
                  return shadows.length ? { boxShadow: shadows.join(', ') } : undefined;
                })()}
                onDoubleClick={() => onConnect(c.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ id: c.id, anchor: pointAnchor(e.clientX, e.clientY), align: 'left' });
                }}
                onKeyDown={(e) => e.key === 'Enter' && onConnect(c.id)}
              >
                <EngineBadge engine={c.engine} size={32} />
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-ink">{c.name}</span>
                    <EnvTag env={c.environment} />
                    {tlsWarning(c) && (
                      <span className="flex shrink-0 items-center gap-1 rounded bg-warning/12 px-1.5 py-px text-[10.5px] font-medium text-warning" title={tlsWarning(c) ?? ''} data-testid="tls-badge">
                        <ShieldAlert size={11} /> {c.tls === 'required' ? 'TLS not verified' : 'No TLS'}
                      </span>
                    )}
                  </div>
                  <div className="mono mt-0.5 flex min-w-0 gap-1.5 text-[12px] text-ink-3" title={connectionSubtitle(c)}>
                    <span className="max-w-[70%] shrink-0 truncate text-ink-2">{parts.main}</span>
                    {parts.rest.map((r) => (
                      <span key={r} className="flex min-w-0 gap-1.5">
                        <span className="shrink-0">·</span>
                        <span className="truncate">{r}</span>
                      </span>
                    ))}
                  </div>
                </div>
                <span className="w-20 text-right text-[12px] text-ink-3" title={lastUsed[c.id] ? new Date(lastUsed[c.id]).toLocaleString() : 'Not opened yet'}>
                  {relativeTime(lastUsed[c.id])}
                </span>
                {connecting === c.id ? (
                  <Loader2 size={16} className="mx-8 animate-spin text-ink-3" />
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      className="icon-btn opacity-0 group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        openMenuAt(c.id, e.currentTarget);
                      }}
                      aria-label="More"
                    >
                      <MoreHorizontal size={16} />
                    </button>
                    <button className={cx('btn w-24 justify-center', recent && '!border-ink !bg-ink !text-bg hover:!opacity-90')} onClick={() => onConnect(c.id)}>
                      Connect
                    </button>
                  </div>
                )}
                {menu?.id === c.id &&
                  createPortal(
                  <div ref={menuRef} className="fade-in fixed z-50 w-40 rounded-lg border border-line-strong bg-surface-2 p-1 text-[12.5px] shadow-[var(--shadow)]" style={menuStyle} data-testid="connection-menu">
                    <button className={MENU_ITEM} onClick={() => (setMenu(null), onEdit(c))}>
                      <Pencil size={14} /> Edit
                    </button>
                    <button className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-danger hover:bg-danger-soft" onClick={() => (setMenu(null), onDelete(c))}>
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>,
                  document.getElementById('portal') ?? document.body,
                )}
              </div>
            );
          })}
          {!items.length && (
            <div className="flex items-center gap-3 py-4 pl-11 pr-4 text-[12.5px] text-ink-3" data-testid="empty-project">
              <span className="flex-1">No connections yet. Add one, or drag a connection here.</span>
              {onAddConnection && (
                <button className="btn h-8 px-3" onClick={onAddConnection} data-testid="empty-project-add">
                  <Plus size={14} /> New connection
                </button>
              )}
            </div>
          )}
          {showUngroupedHint && <div className="border-t border-line py-2.5 pl-11 pr-4 text-[12.5px] text-ink-3">Drag a connection onto a project to group it.</div>}
        </div>
      )}
    </section>
  );
}

/** The click that ends a drag does not fold the project under the pointer. */
function swallowClick() {
  const swallow = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}

/** A drag was cancelled with the button still down: its release is not a click either. A new press comes too late for that. */
function swallowNextRelease() {
  const off = () => {
    window.removeEventListener('mouseup', onUp);
    window.removeEventListener('mousedown', off, true);
  };
  const onUp = () => {
    off();
    swallowClick();
  };
  window.addEventListener('mouseup', onUp);
  window.addEventListener('mousedown', off, true);
}

/** Where a dragged project or connection would land: next to a project, next to a connection, or into a project */
type DropTarget = { kind: 'project'; name: string; before: boolean } | { kind: 'row'; id: string; before: boolean } | { kind: 'into'; project: string | null };

/** A project (`id`: its name) or connection being dragged on the start screen */
interface CardDrag {
  kind: 'project' | 'connection';
  id: string;
  label: string;
  x: number;
  y: number;
  target: DropTarget | null;
}

const MENU_ITEM = 'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-surface-3';

/** New project: a name and the connections to put in it */
function NewProjectDialog({ connections, projects, onClose }: { connections: ConnectionConfig[]; projects: Map<string, ProjectInfo>; onClose: () => void }) {
  const [name, setName] = useState('');
  // none picked: an empty project, to add connections to later
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const n = name.trim();
    if (!n) return;
    // a taken name: with connections ticked it asks to move them there, without it says so here
    const result = await useApp.getState().createProject(n, [...picked]);
    if (result === 'taken') setError(`There is already a project called "${n}".`);
    else if (result === 'done') onClose();
  };
  return (
    <div className="fade-in mb-4 rounded-xl border border-line bg-surface p-4" data-testid="new-project-dialog" onClick={(e) => e.stopPropagation()}>
      <div className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-ink">
        <FolderInput size={15} /> New project
      </div>
      <input
        className="field mb-3"
        placeholder="Project name, e.g. Sollit"
        value={name}
        onChange={(e) => (setName(e.target.value), setError(null))}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          else if (e.key === 'Escape') onClose();
        }}
        data-testid="new-project-name"
      />
      {error && <div className="-mt-1.5 mb-3 text-[12.5px] text-danger">{error}</div>}
      {connections.length > 0 && <div className="label mb-1.5">Connections in it (optional: you can add them later)</div>}
      <div className="max-h-60 space-y-0.5 overflow-y-auto">
        {connections.map((c) => (
          <label key={c.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-surface-2">
            <input
              type="checkbox"
              checked={picked.has(c.id)}
              onChange={(e) =>
                setPicked((p) => {
                  const n = new Set(p);
                  if (e.target.checked) n.add(c.id);
                  else n.delete(c.id);
                  return n;
                })
              }
            />
            <span className="truncate">{c.name}</span>
            <EnvTag env={c.environment} />
            {projects.get(c.id) && <span className="ml-auto truncate text-[11.5px] text-ink-3">now in {projects.get(c.id)!.name}</span>}
          </label>
        ))}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={save} disabled={!name.trim()} data-testid="new-project-create">
          Create project
        </button>
      </div>
    </div>
  );
}
