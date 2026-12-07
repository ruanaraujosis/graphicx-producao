import { useSyncExternalStore } from "react";

/**
 * Aviso do sistema (a notificação do navegador) enquanto a página está aberta,
 * mesmo em outra aba ou minimizada. Sem permissão, não faz nada: a tela já
 * mostra o aviso na própria página.
 */
export function canAskNotification() {
  return typeof window !== "undefined" && "Notification" in window
    ? Notification.permission === "default"
    : false;
}

const listeners = new Set<() => void>();

/** true enquanto dá para pedir permissão (o botão some depois da resposta). */
export function useCanAskNotification() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    canAskNotification,
    () => false,
  );
}

export async function askNotification() {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  const result = await Notification.requestPermission();
  listeners.forEach((cb) => cb());
  return result === "granted";
}

export async function systemNotify(title: string, body: string, url?: string) {
  if (typeof window === "undefined") return;
  if (!document.hidden) return;
  try {
    navigator.vibrate?.([120, 60, 120]);
  } catch {
    // Alguns navegadores bloqueiam a vibração sem toque do usuário.
  }
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body, icon: "/icon/192", tag: url ?? title });
    n.onclick = () => {
      window.focus();
      if (url) window.location.href = url;
      n.close();
    };
  } catch {
    // Celulares exigem service worker para notificar; a página já mostra o aviso.
  }
}
