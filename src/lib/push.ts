// Notifikasi push perangkat ini (Web Push). Jadwal dan penerimanya diatur workflow n8n, sama dengan reminder email.
import { ApiError, call } from './api';
import { isIos, isStandalone } from './pwa';

const KEY = 'nr_push'; // { user, endpoint }: akun yang mengaktifkan notifikasi di browser ini
type Saved = { user: number; endpoint: string };
const saved = {
  get(): Saved | null { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } },
  set(v: Saved | null) { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* storage diblokir */ } },
};

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registration = async () => (supported() ? (await navigator.serviceWorker.getRegistration()) || null : null);

export async function pushState(userId: number): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await (await registration())?.pushManager.getSubscription();
  const s = saved.get();
  return Notification.permission === 'granted' && sub && s?.user === userId && s.endpoint === sub.endpoint ? 'on' : 'off';
}

const toBytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a || a.byteLength !== b.length) return false;
  const x = new Uint8Array(a);
  return b.every((v, i) => v === x[i]);
};

const within = <T,>(p: Promise<T>, ms: number, message: string) =>
  Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error(message)), ms))]);

/** Daftarkan browser ini ke layanan push dan simpan langganannya di server */
async function register(userId: number, fresh = false, retry = true): Promise<void> {
  const reg = await within(navigator.serviceWorker.ready, 10000, 'Aplikasi belum siap. Muat ulang halaman lalu coba lagi.');
  const { publicKey } = await call<{ publicKey: string }>('push.config');
  const key = toBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  const replaces = sub?.endpoint;
  if (sub && (fresh || !sameKey(sub.options.applicationServerKey, key))) { await sub.unsubscribe(); sub = null; }
  if (!sub) {
    const failed = 'Browser gagal mendaftar ke layanan notifikasi. Pastikan notifikasi tidak diblokir browser atau jaringan, lalu coba lagi.';
    try { sub = await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 60000, failed); }
    catch { throw new Error(failed); }
  }
  try {
    await call('push.subscribe', { subscription: sub.toJSON(), publicKey, replaces: replaces !== sub.endpoint ? replaces : undefined });
  } catch (e) {
    await sub.unsubscribe().catch(() => false);
    if (retry && (e as ApiError).code === 'KEY_CHANGED') return register(userId, true, false);
    saved.set(null);
    throw e;
  }
  saved.set({ user: userId, endpoint: sub.endpoint });
}

/** Dipanggil langsung dari klik tombol supaya browser mau menampilkan permintaan izin */
export async function enablePush(userId: number) {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') throw new Error('Izin notifikasi ditolak. Izinkan lewat ikon di sebelah alamat situs, lalu coba lagi.');
  if (permission !== 'granted') throw new Error('Izin notifikasi belum diberikan.');
  try { await register(userId); }
  catch (e) {
    if ((e as ApiError).code === 'BAD_ACTION') throw new Error('Server belum mendukung notifikasi. Hubungi superadmin.');
    throw e;
  }
}

/** Matikan notifikasi di perangkat ini. Pembatalan di browser tetap jalan walaupun server tidak terjangkau. */
export async function dropPush() {
  try {
    const sub = await (await registration())?.pushManager.getSubscription();
    const owned = !!saved.get();
    saved.set(null);
    if (!sub) return;
    await sub.unsubscribe();
    if (owned) await call('push.unsubscribe', { endpoint: sub.endpoint });
  } catch { /* server membersihkan sendiri langganan yang sudah mati */ }
}

/** Saat aplikasi dibuka: buang langganan milik akun lain, pulihkan langganan akun ini kalau sudah tidak berlaku */
export async function syncPush(userId: number) {
  try {
    const s = saved.get();
    const reg = await registration();
    if (!reg) return;
    const sub = await reg.pushManager.getSubscription();
    if (!s || s.user !== userId) {
      saved.set(null);
      await sub?.unsubscribe();
      return;
    }
    if (Notification.permission !== 'granted') return;
    if (!sub || sub.endpoint !== s.endpoint) return void await register(userId);
    const r = await call<{ publicKey: string; active: boolean; expired: boolean }>('push.config', { endpoint: sub.endpoint });
    if (!r.active || !sameKey(sub.options.applicationServerKey, toBytes(r.publicKey))) await register(userId, r.expired);
  } catch { /* dicoba lagi saat aplikasi dibuka berikutnya */ }
}

export async function testPush() {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) throw new Error('Notifikasi di perangkat ini belum aktif.');
  await call('push.test', { endpoint: sub.endpoint });
}
