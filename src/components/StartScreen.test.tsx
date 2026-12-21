import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ConnectionConfig } from '../lib/types';
import { useApp } from '../store/app';
import StartScreen from './StartScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const conn = (id: string, group: string | null, environment: ConnectionConfig['environment'] = 'dev'): ConnectionConfig =>
  ({ id, name: id, engine: 'mysql', environment, host: '127.0.0.1', port: 3306, user: 'u', database: 'd', tls: 'off', filePath: null, claudeAccess: null, projectFolder: null, group }) as ConnectionConfig;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const setProject = vi.fn(async () => {});

beforeEach(() => {
  localStorage.clear();
  setProject.mockClear();
  useApp.setState({
    connections: [conn('alpha-1', 'Alpha'), conn('alpha-2', 'Alpha', 'prod'), conn('beta-1', 'Beta'), conn('gamma-1', 'Gamma')],
    savedProjects: ['Alpha', 'Beta', 'Gamma'],
    projectOrder: [],
    connectionOrder: [],
    setProject,
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<StartScreen embedded />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const projectNames = () => [...host.querySelectorAll('[data-testid="project-group"]')].map((g) => g.querySelector('[data-testid="project-header"] .font-semibold')?.textContent);
const connectionNames = (project: string) => {
  const group = [...host.querySelectorAll('[data-testid="project-group"]')].find((g) => g.querySelector('[data-testid="project-header"]')?.textContent?.includes(project))!;
  return [...group.querySelectorAll('[data-testid="connection-card"] span.truncate.font-semibold')].map((e) => e.textContent);
};

/** a drag in jsdom: no DataTransfer, no layout; `y` is where the pointer is in a 100 px tall element at the top */
function drag(source: Element, target: Element, y: number) {
  const store = new Map<string, string>();
  const dataTransfer = { setData: (t: string, v: string) => store.set(t, v), getData: (t: string) => store.get(t) ?? '', get types() { return [...store.keys()]; }, effectAllowed: 'all', dropEffect: 'move' };
  target.getBoundingClientRect = () => ({ top: 0, height: 100, bottom: 100, left: 0, right: 100, width: 100, x: 0, y: 0, toJSON: () => ({}) });
  const fire = (el: Element, type: string) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { dataTransfer, clientY: y });
    act(() => {
      el.dispatchEvent(e);
    });
  };
  fire(source, 'dragstart');
  fire(target, 'dragover');
  fire(target, 'drop');
  fire(source, 'dragend');
}

it('projects show A–Z until one is dragged; the order is remembered', () => {
  expect(projectNames()).toEqual(['Alpha', 'Beta', 'Gamma']);
  const headers = host.querySelectorAll('[data-testid="project-header"]');
  const groups = host.querySelectorAll('[data-testid="project-group"]');
  // Gamma onto the top half of Alpha
  drag(headers[2], groups[0], 10);
  expect(projectNames()).toEqual(['Gamma', 'Alpha', 'Beta']);
  expect(JSON.parse(localStorage.getItem('rowline.projectOrder')!)).toEqual(['Gamma', 'Alpha', 'Beta']);
});

it('a connection dragged within its project changes its place there only', async () => {
  // production first by default
  expect(connectionNames('Alpha')).toEqual(['alpha-2', 'alpha-1']);
  const cards = () => host.querySelectorAll('[data-testid="connection-card"]');
  // alpha-2 onto the bottom half of alpha-1
  drag(cards()[0], cards()[1], 90);
  await act(async () => {});
  expect(connectionNames('Alpha')).toEqual(['alpha-1', 'alpha-2']);
  expect(setProject).not.toHaveBeenCalled();
});

it('a connection dropped on a row of another project moves into that project', async () => {
  const card = (id: string) => [...host.querySelectorAll('[data-testid="connection-card"]')].find((c) => c.textContent?.includes(id))!;
  drag(card('beta-1'), card('alpha-1'), 10);
  await act(async () => {});
  expect(setProject).toHaveBeenCalledWith(['beta-1'], 'Alpha');
  const order = JSON.parse(localStorage.getItem('rowline.connectionOrder')!) as string[];
  expect(order.indexOf('beta-1')).toBe(order.indexOf('alpha-1') - 1);
});
