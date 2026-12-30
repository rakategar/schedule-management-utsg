import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer, Search } from 'lucide-react';
import { call } from '../lib/api';
import { STATUS_LABEL, exportReminders, matchStatus } from '../lib/exportReminders';
import type { ExportFormat, ExportStatus } from '../lib/exportReminders';
import { ROLE_LABEL } from '../lib/types';
import type { Reminder, User } from '../lib/types';
import { useSession } from '../session';
import { ErrorBox, Modal, useLoad, useToast } from '../components/ui';

type Owner = 'me' | 'all' | 'pick';

const displayName = (u: Pick<User, 'fullName' | 'username'>) => u.fullName || u.username;

// Reminder dibuat oleh user ini? createdById dipakai kalau backend sudah mengirimnya; kalau belum, cocokkan nama tampilan
const createdBy = (r: Reminder, u: User) => (r.createdById != null ? r.createdById === u.id : r.createdBy === displayName(u));

/**
 * Reminder "milik" seorang user:
 * - USER       → semua reminder di unit kerjanya (sama dengan yang tampil di menu Reminder miliknya)
 * - SUPERADMIN / ADMIN → reminder yang dia buat (tidak terikat satu unit kerja)
 */
const ownedBy = (r: Reminder, u: User) => (u.role === 'USER' ? u.divisionId != null && r.divisionId === u.divisionId : createdBy(r, u));

const listNames = (names: string[]) => (names.length <= 5 ? names.join(', ') : `${names.slice(0, 5).join(', ')}, dan ${names.length - 5} lainnya`);

export function ReminderExportModal({ onClose }: { onClose: () => void }) {
  const { user, isMulti } = useSession();
  const toast = useToast();
  const [status, setStatus] = useState<ExportStatus>('ongoing');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [owner, setOwner] = useState<Owner>(isMulti ? 'all' : 'me');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // Data selalu diambil ulang dari server tanpa filter tampilan, supaya isi cetakan tidak bergantung pada filter di halaman
  const { data, error, loading } = useLoad(async () => {
    const [rem, us] = await Promise.all([
      call<{ reminders: Reminder[] }>('reminders.list'),
      isMulti ? call<{ users: User[] }>('users.list') : Promise.resolve({ users: [] as User[] }),
    ]);
    return { reminders: rem.reminders, users: us.users };
  }, [isMulti]);
  const reminders = data?.reminders || [];
  const users = data?.users || [];

  const shownUsers = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return users.filter(u => !needle || [u.fullName, u.username, u.divisionName, u.role].join(' ').toLowerCase().includes(needle));
  }, [users, q]);

  const { rows, ownerText } = useMemo(() => {
    let scope: Reminder[];
    let text: string;
    if (!isMulti) {
      // Server sudah membatasi reminders.list ke unit kerja user ini
      scope = reminders;
      text = `${displayName(user)}${user.divisionName ? ` (${user.divisionName})` : ''}`;
    } else if (owner === 'me') {
      scope = reminders.filter(r => createdBy(r, user));
      text = `${displayName(user)} (${ROLE_LABEL[user.role]})`;
    } else if (owner === 'pick') {
      const sel = users.filter(u => picked.has(u.id));
      scope = reminders.filter(r => sel.some(u => ownedBy(r, u)));
      text = sel.length ? listNames(sel.map(u => (u.role === 'USER' && u.divisionName ? `${displayName(u)} (${u.divisionName})` : displayName(u)))) : '-';
    } else {
      scope = reminders;
      text = 'Semua user';
    }
    const out = scope
      .filter(r => matchStatus(status, r))
      .sort((a, b) => a.divisionName.localeCompare(b.divisionName) || String(a.dueDate ?? '9999').localeCompare(String(b.dueDate ?? '9999')) || a.name.localeCompare(b.name, 'id', { numeric: true }));
    return { rows: out, ownerText: text };
  }, [reminders, users, isMulti, owner, picked, status, user]);

  const toggle = (id: number) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShownPicked = shownUsers.length > 0 && shownUsers.every(u => picked.has(u.id));
  const toggleShown = () => setPicked(s => {
    const n = new Set(s);
    shownUsers.forEach(u => (allShownPicked ? n.delete(u.id) : n.add(u.id)));
    return n;
  });

  const noUser = isMulti && owner === 'pick' && picked.size === 0;
  const run = async () => {
    setErr('');
    setBusy(true);
    try {
      await exportReminders(format, rows, { status, owner: ownerText, printedBy: displayName(user) });
      toast(`${format === 'pdf' ? 'PDF' : 'Excel'} berisi ${rows.length} reminder berhasil dibuat`);
      onClose();
    } catch (e) {
      setErr(`Gagal membuat file: ${(e as Error).message}`);
      setBusy(false);
    }
  };

  return (
    <Modal title="Cetak reminder" onClose={() => { if (!busy) onClose(); }} footer={<>
      <span className="caption grow num">{loading ? 'Memuat data…' : noUser ? 'Pilih minimal satu user.' : `${rows.length} reminder akan dicetak`}</span>
      <button className="btn" onClick={onClose} disabled={busy}>Batal</button>
      <button className="btn btn-primary" onClick={run} disabled={busy || loading || !!error || noUser || !rows.length}>
        <Printer />{busy ? 'Membuat file…' : `Cetak ${format === 'pdf' ? 'PDF' : 'Excel'}`}
      </button>
    </>}>
      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="field">
        <span className="label">Status reminder</span>
        <div className="seg" role="group" aria-label="Status reminder">
          {(['ongoing', 'done', 'all'] as ExportStatus[]).map(s => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>{s === 'all' ? 'Semua' : STATUS_LABEL[s]}</button>
          ))}
        </div>
        <div className="help">On going = aktif, diproses, dan dijeda. Done = sudah ditandai selesai.</div>
      </div>

      <div className="field">
        <span className="label">Reminder milik</span>
        {isMulti ? (
          <>
            <div className="seg" role="group" aria-label="Pemilik reminder">
              <button type="button" aria-pressed={owner === 'me'} onClick={() => setOwner('me')}>Saya sendiri</button>
              <button type="button" aria-pressed={owner === 'all'} onClick={() => setOwner('all')}>Semua user</button>
              <button type="button" aria-pressed={owner === 'pick'} onClick={() => setOwner('pick')}>User terpilih</button>
            </div>
            <div className="help">
              {owner === 'me' && 'Reminder yang Anda buat sendiri.'}
              {owner === 'all' && 'Seluruh reminder dari semua unit kerja.'}
              {owner === 'pick' && 'Untuk user biasa: reminder di unit kerjanya. Untuk superadmin: reminder yang dia buat.'}
            </div>
            {owner === 'pick' && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="toolbar" style={{ padding: 0, border: 0, flexWrap: 'nowrap' }}>
                  <div className="search" style={{ maxWidth: 'none' }}><Search /><input className="input" placeholder="Cari user atau unit kerja…" value={q} onChange={e => setQ(e.target.value)} aria-label="Cari user" /></div>
                  <button type="button" className="btn btn-sm" onClick={toggleShown} disabled={!shownUsers.length}>{allShownPicked ? 'Kosongkan' : 'Pilih semua'}</button>
                </div>
                <div className="stack" style={{ gap: 2, maxHeight: 220, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 'var(--radius-input)', padding: 8 }}>
                  {loading && <div className="caption">Memuat user…</div>}
                  {!loading && !shownUsers.length && <div className="caption">Tidak ada user yang cocok.</div>}
                  {shownUsers.map(u => (
                    <label key={u.id} className="check" style={{ padding: '4px 0' }}>
                      <input type="checkbox" checked={picked.has(u.id)} onChange={() => toggle(u.id)} />
                      <span className="grow">{displayName(u)} <span className="caption">@{u.username}</span></span>
                      <span className="caption">{u.role === 'USER' ? u.divisionName || '-' : ROLE_LABEL[u.role]}{u.isActive ? '' : ' · nonaktif'}</span>
                    </label>
                  ))}
                </div>
                <div className="caption num">{picked.size} user dipilih</div>
              </div>
            )}
          </>
        ) : (
          <div className="help">Reminder milik Anda{user.divisionName ? ` di unit kerja ${user.divisionName}` : ''}.</div>
        )}
      </div>

      <div className="field">
        <span className="label">Format file</span>
        <div className="seg" role="group" aria-label="Format file">
          <button type="button" aria-pressed={format === 'pdf'} onClick={() => setFormat('pdf')}><FileText size={14} style={{ verticalAlign: -2, marginRight: 6 }} />PDF</button>
          <button type="button" aria-pressed={format === 'xlsx'} onClick={() => setFormat('xlsx')}><FileSpreadsheet size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Excel</button>
        </div>
      </div>

      {!loading && !error && !noUser && !rows.length && <div className="alert alert-info">Tidak ada reminder yang cocok dengan pilihan ini.</div>}
      {err && <ErrorBox>{err}</ErrorBox>}
    </Modal>
  );
}
