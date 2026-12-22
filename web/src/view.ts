/**
 * Flat board or the 3D table. Purely local, like the theme: a taste, not a rule.
 * Nothing here touches the DOM at import time, so the geometry tests can pull
 * the module into node without a browser.
 */
export const VIEWS = [
  { id: '3d', label: '3D table' },
  { id: 'flat', label: 'Flat board' },
] as const;

export type ViewId = (typeof VIEWS)[number]['id'];

const KEY = 'piazza:view';

/** Anything unknown (an old or hand-edited value) falls back to the default. */
export function resolveView(raw: string | null | undefined): ViewId {
  return VIEWS.some(v => v.id === raw) ? (raw as ViewId) : VIEWS[0].id;
}

export function storedView(): ViewId {
  return resolveView(localStorage.getItem(KEY));
}

export function setView(id: ViewId): void {
  localStorage.setItem(KEY, id);
}

/**
 * Whether this browser can give us a WebGL context at all. Probed on a
 * throwaway canvas rather than by constructing the real renderer, so a machine
 * without WebGL falls back to the flat board before anything is mounted and
 * without a half-built scene to tear down.
 */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
