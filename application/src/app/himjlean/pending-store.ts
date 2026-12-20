import { useEffect, useSyncExternalStore } from "react";

// Compte les attentes en cours dans l'espace : liens en navigation, formulaires et actions.
// La barre de progression s'affiche tant qu'au moins une attente est active.
let count = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePendingCount() {
  return useSyncExternalStore(subscribe, () => count, () => 0);
}

// Déclare une attente tant que active vaut vrai.
export function usePendingTracker(active: boolean) {
  useEffect(() => {
    if (!active) return;
    count += 1;
    emit();
    return () => {
      count -= 1;
      emit();
    };
  }, [active]);
}
