import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** `true` só no navegador (depois da hidratação). Útil para formatar datas no fuso local. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
