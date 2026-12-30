import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { ApiError, call } from '../lib/api';
import { fmtDate, presetLabel, summarizeDays } from '../lib/format';
import { IMPORT_MAX, downloadTemplate, parseFile } from '../lib/importReminders';
import type { ImportItem } from '../lib/importReminders';
import type { Preset, Recurrence } from '../lib/types';
import { useSession } from '../session';
import { Badge, ErrorBox, Modal, useToast } from '../components/ui';

interface CheckedRow {
  row: number; ok: boolean; duplicate: boolean; errors: string[]; warnings: string[];
  name: string; divisionName: string; dueDate: string | null; dueText: string;
  preset: Preset; reminderDays: number[]; recipients: string;
  channelEmail: boolean; channelTelegram: boolean; recurrenceType: Recurrence;
}
interface Checked { fileName: string; items: ImportItem[]; examples: number[]; rows: CheckedRow[] }

const REPEAT: Record<Recurrence, string> = { NONE: '', MONTHLY: 'Bulanan', YEARLY: 'Tahunan' };

export function ReminderImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const { user, isMulti, isSuper, divisions } = useSession();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'' | 'template' | 'check' | 'import'>('');
  const [drag, setDrag] = useState(false);
  const [err, setErr] = useState('');
  const [checked, setChecked] = useState<Checked | null>(null);

  const good = checked?.rows.filter(r => r.ok) || [];
  const bad = checked?.rows.filter(r => !r.ok) || [];

  const template = async () => {
    setErr(''); setBusy('template');
    try {
      const names = divisions.filter(d => d.isActive).map(d => d.name);
      await downloadTemplate({
        multi: isMulti, divisions: names, downloadedBy: user.fullName || user.username,
        scope: isSuper ? 'Semua unit kerja' : isMulti ? names.join(', ') || '-' : user.divisionName || '-',
      });
    } catch (e) { setErr(`Template gagal dibuat: ${(e as Error).message}`); }
    setBusy('');
  };

  const check = async (file: File | undefined) => {
    if (!file || busy) return;
    setErr(''); setChecked(null); setBusy('check');
    try {
      const { items, examples } = await parseFile(file);
      const { rows } = await call<{ rows: CheckedRow[] }>('reminders.import', { items, dryRun: true });
      setChecked({ fileName: file.name, items, examples, rows });
    } catch (e) { setErr((e as Error).message); }
    setBusy('');
    if (input.current) input.current.value = ''; // supaya file yang sama bisa dipilih lagi setelah diperbaiki
  };

  const run = async () => {
    if (!checked || !good.length) return;
    setErr(''); setBusy('import');
    try {
      const pick = new Set(good.map(r => r.row));
      const { imported } = await call<{ imported: number }>('reminders.import', { items: checked.items.filter(i => pick.has(i.row)), fileName: checked.fileName });
      toast(`${imported} reminder berhasil diimpor`);
      onImported();
      onClose();
    } catch (e) {
      // Koneksi putus di tengah jalan: server mungkin sudah menyimpan. Pemeriksaan ulang akan menandainya sebagai duplikat.
      const lost = !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
      setErr((e as Error).message + (lost ? ' Data mungkin sudah tersimpan. Unggah ulang filenya: baris yang sudah masuk akan ditandai duplikat.' : ''));
      if (lost) { setChecked(null); onImported(); }
      setBusy('');
    }
  };

  const drop = (e: DragEvent) => { e.preventDefault(); setDrag(false); check(e.dataTransfer.files[0]); };

  return (
    <Modal size="lg" title="Impor reminder dari Excel" onClose={() => { if (busy !== 'import') onClose(); }} footer={checked ? <>
      <span className="caption grow num">{good.length} siap diimpor{bad.length ? `, ${bad.length} dilewati` : ''}</span>
      <button className="btn" onClick={() => { setChecked(null); setErr(''); }} disabled={!!busy}>Ganti file</button>
      <button className="btn btn-primary" onClick={run} disabled={!!busy || !good.length}>{busy === 'import' ? 'Mengimpor…' : `Impor ${good.length} reminder`}</button>
    </> : <button className="btn" onClick={onClose}>Tutup</button>}>
      {err && <ErrorBox>{err}</ErrorBox>}
      {!checked ? (
        <>
          <div className="field">
            <span className="label">1. Unduh dan isi template</span>
            <div className="row wrap" style={{ gap: 12 }}>
              <button type="button" className="btn" onClick={template} disabled={!!busy}><Download />{busy === 'template' ? 'Membuat template…' : 'Unduh template'}</button>
              <span className="help grow">Hapus baris contoh, lalu isi satu reminder per baris. Maksimal {IMPORT_MAX} reminder per file.</span>
            </div>
          </div>
          <div className="field">
            <span className="label">2. Unggah file yang sudah diisi</span>
            <button type="button" className={`dropzone ${drag ? 'is-over' : ''}`} disabled={!!busy} onClick={() => input.current?.click()}
              onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={drop}>
              <Upload />
              <strong>{busy === 'check' ? 'Memeriksa file…' : 'Pilih file atau tarik ke sini'}</strong>
              <span className="caption">Format .xlsx, maksimal 5 MB. Data diperiksa dulu dan belum disimpan.</span>
            </button>
            <input ref={input} type="file" accept=".xlsx" hidden onChange={e => check(e.target.files?.[0])} aria-label="File Excel reminder" />
          </div>
        </>
      ) : (
        <>
          <div className="row wrap" style={{ gap: 8 }}><FileSpreadsheet size={16} /><strong className="grow" style={{ wordBreak: 'break-word' }}>{checked.fileName}</strong>
            <Badge tone="fresh">{good.length} siap</Badge>{bad.length > 0 && <Badge tone="expired">{bad.length} bermasalah</Badge>}</div>
          {checked.examples.length > 0 && <div className="alert alert-info">Baris {checked.examples.join(', ')} dilewati karena masih berisi tanda contoh di kolom Keterangan.</div>}
          {bad.length > 0 && <div className="alert alert-warn"><AlertTriangle /><span>{good.length ? 'Baris bermasalah tidak ikut diimpor. Lanjutkan dengan baris yang siap, atau perbaiki filenya lalu unggah lagi.' : 'Semua baris bermasalah. Perbaiki filenya lalu unggah lagi.'}</span></div>}
          <div className="table-wrap import-preview">
            <table className="data">
              <thead><tr><th>Baris</th><th>Nama</th>{isMulti && <th>Unit kerja</th>}<th>Jatuh tempo</th><th>Pengingat</th><th>Hasil</th></tr></thead>
              <tbody>
                {[...bad, ...good].map(r => (
                  <tr key={r.row}>
                    <td className="num">{r.row}</td>
                    <td style={{ minWidth: 160 }}><div className="cell-title">{r.name || '—'}</div><div className="cell-sub">{[r.channelEmail && r.recipients, r.channelTelegram && 'Telegram', REPEAT[r.recurrenceType]].filter(Boolean).join(' · ')}</div></td>
                    {isMulti && <td>{r.divisionName || '—'}</td>}
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>{r.dueDate ? fmtDate(r.dueDate) : r.dueText || '—'}</td>
                    <td className="small">{r.ok ? <>{summarizeDays(r.reminderDays)}<div className="cell-sub">{presetLabel(r.preset)}</div></> : '—'}</td>
                    <td className="small" style={{ minWidth: 200 }}>
                      {r.ok ? <Badge tone="fresh">Siap</Badge> : <Badge tone="expired">{r.duplicate ? 'Duplikat' : 'Perlu diperbaiki'}</Badge>}
                      {[...r.errors, ...r.warnings].map(t => <div key={t} className="cell-sub" style={{ whiteSpace: 'normal' }}>{t}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}
