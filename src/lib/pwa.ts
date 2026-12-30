// Pemasangan aplikasi (PWA): service worker dan tombol "Pasang aplikasi"
import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState = 'installed' | 'ready' | 'ios' | 'manual';

let promptEvent: InstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(fn => fn());
const standalone = window.matchMedia('(display-mode: standalone)');

export const isStandalone = () => standalone.matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPhone dan iPad (iPad mengaku sebagai Mac, tetapi punya layar sentuh) */
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Dipanggil sebelum React dirender karena browser bisa mengirim beforeinstallprompt lebih dulu */
export function setupPwa() {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptEvent = e as InstallPromptEvent; justInstalled = false; changed(); });
  window.addEventListener('appinstalled', () => { promptEvent = null; justInstalled = true; changed(); });
  standalone.addEventListener?.('change', changed);
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', e => {
    // Notifikasi diklik saat aplikasi sudah terbuka
    if (e.data?.type === 'open' && typeof e.data.hash === 'string' && e.data.hash.startsWith('#/')) window.location.hash = e.data.hash;
  });
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => { /* aplikasi tetap jalan tanpa service worker */ }); });
}

const state = (): InstallState => (isStandalone() || justInstalled ? 'installed' : promptEvent ? 'ready' : isIos() ? 'ios' : 'manual');

export const useInstallState = () => useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, state);

/** Tampilkan dialog pemasangan browser. Hanya bisa dipakai sekali per kejadian. */
export async function promptInstall(): Promise<boolean> {
  const e = promptEvent;
  if (!e) return false;
  await e.prompt();
  const { outcome } = await e.userChoice;
  promptEvent = null;
  if (outcome === 'accepted') justInstalled = true;
  changed();
  return outcome === 'accepted';
}
