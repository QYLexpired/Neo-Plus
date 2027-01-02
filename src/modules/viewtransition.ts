import { createNeoLifecycleGuard } from '../main/lifecycle';
export function withViewTransition(callback: () => void): void {
  if (!document.startViewTransition) {
    callback();
    return;
  }
  const transition = document.startViewTransition(callback);
  transition.ready.catch(() => {});
  transition.updateCallbackDone.catch(() => {});
  transition.finished.catch(() => {});
}
export function createToggleTransition(apply: (enabled: boolean) => void) {
  let pending: (() => void) | null = null;
  function cancel(): void {
    pending = null;
  }
  function toggle(active: boolean): void {
    if (pending) return cancel();
    const isCurrent = createNeoLifecycleGuard();
    function commit(): void {
      if (pending !== commit) return;
      cancel();
      if (isCurrent()) apply(!active);
    }
    pending = commit;
    withViewTransition(commit);
  }
  return { toggle, cancel };
}
