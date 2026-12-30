import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BellRing, CheckCircle2, Download, MonitorSmartphone, Send } from 'lucide-react';
import { promptInstall, useInstallState } from '../lib/pwa';
import { dropPush, enablePush, pushState, testPush, type PushState } from '../lib/push';
import { useSession } from '../session';
import { ErrorBox, Switch, useToast } from '../components/ui';

const Steps = ({ children }: { children: ReactNode }) => <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6, fontSize: 13 }}>{children}</ol>;

/** Kartu Profil: pasang Reminder UTSG sebagai aplikasi */
export function InstallCard() {
  const state = useInstallState();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const install = async () => {
    setBusy(true);
    try { if (await promptInstall()) toast('Aplikasi dipasang'); } catch (e) { toast((e as Error).message, true); }
    setBusy(false);
  };
  return (
    <div className="panel panel-pad stack" data-card="install">
      <div className="row"><MonitorSmartphone size={18} /><h2 className="grow">Aplikasi</h2></div>
      <div className="row" style={{ gap: 12 }}>
        <img src="/icons/icon-192.png" alt="" width={52} height={52} style={{ borderRadius: 12, border: '1px solid var(--line)', flex: 'none' }} />
        <div className="grow"><b>Reminder UTSG</b><div className="muted small">Buka dari layar utama atau desktop, tanpa mengetik alamat.</div></div>
      </div>
      {state === 'installed' && <div className="alert alert-info"><CheckCircle2 />Aplikasi sudah terpasang di perangkat ini.</div>}
      {state === 'ready' && <div><button className="btn btn-primary" onClick={install} disabled={busy}><Download />{busy ? 'Memasang…' : 'Pasang aplikasi'}</button></div>}
      {state === 'ios' && (
        <Steps>
          <li>Tekan tombol <b>Bagikan</b> di browser.</li>
          <li>Pilih <b>Tambah ke Layar Utama</b>, lalu <b>Tambah</b>.</li>
          <li>Buka Reminder UTSG dari layar utama.</li>
        </Steps>
      )}
      {state === 'manual' && (
        <>
          <Steps>
            <li>Buka halaman ini di Chrome atau Edge.</li>
            <li>Tekan ikon pasang di ujung kanan kolom alamat, atau menu <b>⋮</b> lalu <b>Instal aplikasi</b>.</li>
          </Steps>
          <div className="help">Kalau pilihan itu tidak ada, kemungkinan aplikasinya sudah terpasang di perangkat ini.</div>
        </>
      )}
    </div>
  );
}

/** Kartu Profil: notifikasi push di perangkat ini */
export function PushCard() {
  const { user } = useSession();
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const refresh = useCallback(() => pushState(user.id).then(setState).catch(() => setState('unsupported')), [user.id]);
  useEffect(() => {
    void refresh();
    document.addEventListener('visibilitychange', refresh); // izin bisa diubah di pengaturan browser
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [refresh]);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true); setErr('');
    try { await fn(); toast(done); } catch (e) { setErr((e as Error).message); }
    await refresh();
    setBusy(false);
  };
  const toggle = (on: boolean) => { if (!busy) void run(on ? () => enablePush(user.id) : dropPush, on ? 'Notifikasi aktif di perangkat ini' : 'Notifikasi dimatikan'); };

  return (
    <div className="panel panel-pad stack" data-card="push">
      <div className="row"><BellRing size={18} /><h2 className="grow">Notifikasi</h2>
        {(state === 'on' || state === 'off') && <Switch checked={state === 'on'} onChange={toggle} label="Notifikasi di perangkat ini" />}</div>
      <p className="muted" style={{ margin: 0 }}>Reminder muncul di perangkat ini pada jadwal yang sama dengan reminder email, sekitar pukul 09.00 WIB, walaupun aplikasi sedang ditutup.</p>
      {busy && <div className="help" role="status">Memproses…</div>}
      {state === 'on' && <div><button className="btn" onClick={() => run(testPush, 'Notifikasi uji dikirim')} disabled={busy}><Send />Kirim notifikasi uji</button></div>}
      {state === 'denied' && <div className="alert alert-warn"><BellRing />Notifikasi diblokir untuk situs ini. Izinkan lewat ikon di sebelah alamat situs, lalu kembali ke halaman ini.</div>}
      {state === 'ios-install' && <div className="alert alert-info"><BellRing />Di iPhone dan iPad, pasang aplikasinya dulu, lalu buka dari layar utama untuk mengaktifkan notifikasi.</div>}
      {state === 'unsupported' && <div className="alert alert-warn"><BellRing />Browser ini tidak mendukung notifikasi. Pakai Chrome, Edge, atau Firefox versi terbaru.</div>}
      {err && <ErrorBox>{err}</ErrorBox>}
      {(state === 'on' || state === 'off') && <div className="help">Berlaku per perangkat dan mati saat Anda keluar dari akun. Aktifkan hanya di perangkat pribadi.</div>}
    </div>
  );
}
