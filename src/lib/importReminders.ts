// Template Excel untuk input reminder massal, dan pembaca file yang sudah diisi.
// Di sini hanya membaca isi sel; semua aturan (unit kerja, email, jadwal, duplikat) diperiksa server.
import type { CellValue, DataValidation, Workbook, Worksheet } from 'exceljs';
import { XLSX_MIME, download, logos, nowWib } from './exportReminders';
import { addDays, todayJkt } from './format';

export const IMPORT_MAX = 200;
const MAX_BYTES = 5 * 1024 * 1024;
export const EXAMPLE_MARK = 'ini adalah baris contoh, hapus baris ini';
const HEAD_ROW = 8;

type Field = 'name' | 'division' | 'category' | 'provider' | 'due' | 'schedule' | 'channelEmail' | 'recipients' | 'channelTelegram' | 'recurrence' | 'description';

interface Col { key: Field; head: string; width: number; required?: boolean; example: string | Date; list?: string[]; center?: boolean }

export interface ImportItem {
  row: number; name: string; division: string; category: string; provider: string;
  dueDate: string; dueText: string; schedule: string; channelEmail: string; recipients: string;
  channelTelegram: string; recurrence: string; description: string;
}
export interface ParsedFile { items: ImportItem[]; examples: number[] }

export interface TemplateMeta {
  /** Nama unit kerja aktif yang boleh dipilih */
  divisions: string[];
  /** Admin / superadmin: tampilkan kolom Unit Kerja */
  multi: boolean;
  /** Teks baris "Unit Kerja : …" */
  scope: string;
  downloadedBy: string;
}

const columnsFor = (m: TemplateMeta): Col[] => [
  { key: 'name', head: 'Nama Tugas', width: 36, required: true, example: 'Perpanjangan lisensi Fortinet' },
  ...(m.multi ? [{ key: 'division', head: 'Unit Kerja', width: 26, required: true, example: m.divisions[0] || '' } as Col] : []),
  { key: 'category', head: 'Kategori', width: 20, example: 'Software / License' },
  { key: 'provider', head: 'Vendor / Provider', width: 22, example: 'PT Contoh Vendor' },
  { key: 'due', head: 'Jatuh Tempo', width: 14, required: true, center: true, example: new Date(addDays(todayJkt(), 30) + 'T00:00:00Z') },
  { key: 'schedule', head: 'Jadwal Pengingat', width: 18, center: true, example: 'Standar', list: ['Standar', 'Ketat', 'Jangka panjang'] },
  { key: 'channelEmail', head: 'Kirim Email', width: 11, center: true, example: 'Ya', list: ['Ya', 'Tidak'] },
  { key: 'recipients', head: 'Penerima Email', width: 34, example: 'nama@sig.id, nama2@sig.id' },
  { key: 'channelTelegram', head: 'Kirim Telegram', width: 14, center: true, example: 'Tidak', list: ['Ya', 'Tidak'] },
  { key: 'recurrence', head: 'Berulang', width: 12, center: true, example: 'Tidak', list: ['Tidak', 'Bulanan', 'Tahunan'] },
  { key: 'description', head: 'Keterangan', width: 42, example: EXAMPLE_MARK },
];

const colLetter = (n: number) => String.fromCharCode(64 + n);

export async function downloadTemplate(meta: TemplateMeta) {
  const [{ default: ExcelJS }, [usg, lwu]] = await Promise.all([import('exceljs'), logos()]);
  const now = nowWib();
  const cols = columnsFor(meta);
  const n = cols.length;
  const first = HEAD_ROW + 1;
  const last = HEAD_ROW + IMPORT_MAX;
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.downloadedBy;
  wb.created = new Date();

  const ws = wb.addWorksheet('INPUT REMINDER', {
    views: [{ state: 'frozen', ySplit: HEAD_ROW, activeCell: `A${first}` }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HEAD_ROW}:${HEAD_ROW}` },
  });
  ws.columns = cols.map(c => ({ width: c.width }));

  // Kop: logo UTSG kiri, Leading With Us kanan (rata tepi kolom terakhir)
  for (let i = 1; i <= 3; i++) ws.getRow(i).height = 15;
  const H = 46;
  const lwuW = H * lwu.ratio;
  const lastPx = cols[n - 1].width * 7 + 5;
  // Posisi dalam EMU (1px = 9525); pecahan kolom bawaan exceljs tidak mengikuti lebar kolom sebenarnya
  const at = (col: number, px: number) => ({ nativeCol: col, nativeColOff: Math.round(px * 9525), nativeRow: 0, nativeRowOff: 3 * 9525 }) as unknown as { col: number; row: number };
  ws.addImage(wb.addImage({ base64: usg.dataUrl, extension: 'png' }), { tl: at(0, 4), ext: { width: H * usg.ratio, height: H } });
  ws.addImage(wb.addImage({ base64: lwu.dataUrl, extension: 'png' }), { tl: at(n - 1, Math.max(4, lastPx - lwuW - 4)), ext: { width: lwuW, height: H } });

  const line = (r: number, text: string, font: object, height?: number) => {
    ws.mergeCells(r, 1, r, n);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.font = { name: 'Calibri', ...font };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    if (height) ws.getRow(r).height = height;
  };
  line(4, 'TEMPLATE INPUT DATA REMINDER', { size: 14, bold: true }, 22);
  line(5, `Unit Kerja : ${meta.scope}`, { size: 11, bold: true });
  line(6, `Diunduh ${now.text} WIB oleh ${meta.downloadedBy}. Kolom bertanda * wajib diisi. Jatuh Tempo memakai format DD-MM-YYYY. `
    + 'Jadwal Pengingat yang kosong dianggap Standar, dan Kirim Email yang kosong dianggap Ya. Penerima Email yang kosong memakai email default unit kerja; pisahkan beberapa alamat dengan koma. '
    + `Jangan mengubah baris nama kolom. Maksimal ${IMPORT_MAX} reminder per file. Penjelasan lengkap ada di sheet PETUNJUK.`,
  { size: 9, italic: true, color: { argb: 'FF666666' } }, 45);

  const thin = { style: 'thin' as const, color: { argb: 'FF9E9E9E' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  const head = ws.getRow(HEAD_ROW);
  head.height = 20;
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.head + (c.required ? ' *' : '');
    cell.font = { name: 'Calibri', size: 11, bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9ECEF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = border;
  });

  // Sheet kedua: petunjuk + daftar unit kerja (sumber pilihan dropdown)
  const guide = wb.addWorksheet('PETUNJUK', { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  guide.columns = [{ width: 22 }, { width: 10 }, { width: 86 }];
  const rows: [string, string, string][] = [
    ['Kolom', 'Wajib', 'Cara mengisi'],
    ['Nama Tugas', 'Ya', 'Nama tugas yang diingatkan, maksimal 200 karakter.'],
    ...(meta.multi ? [['Unit Kerja', 'Ya', 'Pilih dari daftar. Nama harus sama dengan yang ada di sistem.'] as [string, string, string]] : []),
    ['Kategori', 'Tidak', 'Misalnya Software / License.'],
    ['Vendor / Provider', 'Tidak', 'Nama vendor atau penyedia.'],
    ['Jatuh Tempo', 'Ya', 'Tanggal dengan format DD-MM-YYYY, misalnya 31-01-2027.'],
    ['Jadwal Pengingat', 'Tidak', 'Standar = H-30, H-14, H-7, H-3, H-1, dan hari H. Ketat = setiap hari dari H-14 sampai hari H. Jangka panjang = H-90, H-60, H-30, H-14, H-7, H-1. Bisa juga daftar hari sendiri, misalnya 45, 20, 5. Kosong = Standar.'],
    ['Kirim Email', 'Tidak', 'Ya atau Tidak. Kosong = Ya.'],
    ['Penerima Email', 'Tidak', 'Satu atau beberapa alamat, dipisah koma. Kosong = email default unit kerja. Wajib diisi kalau unit kerja belum punya email default.'],
    ['Kirim Telegram', 'Tidak', 'Ya atau Tidak. Kosong = Tidak. Dikirim ke grup Telegram unit kerja. Minimal salah satu dari Email atau Telegram harus Ya.'],
    ['Berulang', 'Tidak', 'Tidak, Bulanan, atau Tahunan. Kosong = Tidak. Kalau berulang, jatuh tempo bergeser ke periode berikutnya setelah ditandai selesai.'],
    ['Keterangan', 'Tidak', 'Catatan tambahan yang ikut dikirim di email, maksimal 2000 karakter.'],
  ];
  rows.forEach((v, i) => {
    const r = guide.getRow(i + 1);
    r.values = v;
    r.eachCell(c => {
      c.font = { name: 'Calibri', size: 11, bold: i === 0 };
      c.alignment = { vertical: 'top', wrapText: true };
      c.border = border;
      if (i === 0) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9ECEF' } };
    });
    if (v[2].length > 95) r.height = 15 * Math.ceil(v[2].length / 90);
  });
  const divHead = rows.length + 2;
  if (meta.multi) {
    guide.getCell(divHead, 1).value = 'Daftar Unit Kerja';
    guide.getCell(divHead, 1).font = { name: 'Calibri', size: 11, bold: true };
    meta.divisions.forEach((d, i) => { guide.getCell(divHead + 1 + i, 1).value = d; });
  }

  const rules = (ws as unknown as { dataValidations: { add: (range: string, rule: DataValidation) => void } }).dataValidations;
  cols.forEach((c, i) => {
    const L = colLetter(i + 1);
    for (let r = first; r <= last; r++) {
      const cell = ws.getCell(r, i + 1);
      cell.font = { name: 'Calibri', size: 11 };
      cell.border = border;
      cell.alignment = { vertical: 'middle', horizontal: c.center ? 'center' : 'left', wrapText: ['name', 'recipients', 'description'].includes(c.key) };
      // Teks (@) supaya "30, 14, 7" tidak diubah Excel menjadi angka
      cell.numFmt = c.key === 'due' ? 'dd-mm-yyyy' : '@';
    }
    // Satu aturan per kolom. Kalau dipasang per sel, exceljs menulis rentang yang tumpang tindih dan Excel bisa menganggap file rusak.
    const range = `${L}${first}:${L}${last}`;
    if (c.key === 'division' && meta.divisions.length) {
      rules.add(range, { type: 'list', allowBlank: true, formulae: [`PETUNJUK!$A$${divHead + 1}:$A$${divHead + meta.divisions.length}`], showErrorMessage: true, errorTitle: 'Unit Kerja', error: 'Pilih unit kerja dari daftar.' });
    } else if (c.list) {
      rules.add(range, {
        type: 'list', allowBlank: true, formulae: [`"${c.list.join(',')}"`],
        // Jadwal boleh diisi daftar hari sendiri
        showErrorMessage: c.key !== 'schedule', errorTitle: c.head, error: `Pilih salah satu: ${c.list.join(', ')}.`,
      });
    }
    const ex = ws.getCell(`${L}${first}`);
    ex.value = c.example;
    ex.font = { name: 'Calibri', size: 11, italic: true, color: { argb: 'FF808080' } };
  });

  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: XLSX_MIME }), `Template-Input-Reminder_${now.stamp}.xlsx`);
}

// ===== Membaca file =====

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const HEADS: Record<string, Field> = {
  namatugas: 'name', namareminder: 'name', unitkerja: 'division', kategori: 'category', vendorprovider: 'provider', vendor: 'provider', provider: 'provider',
  jatuhtempo: 'due', tanggaljatuhtempo: 'due', jadwalpengingat: 'schedule', kirimemail: 'channelEmail', penerimaemail: 'recipients',
  kirimtelegram: 'channelTelegram', berulang: 'recurrence', keterangan: 'description',
};

/** Isi sel apa pun (rumus, tautan, teks berformat) → teks atau tanggal */
function plain(v: CellValue | undefined): string | Date {
  if (v == null) return '';
  if (v instanceof Date) return v;
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak';
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map(t => t.text).join('');
    if ('hyperlink' in v) return plain(v.text as CellValue);
    if ('error' in v) return String(v.error);
    if ('formula' in v || 'sharedFormula' in v) return plain((v as { result?: CellValue }).result);
    return '';
  }
  return String(v);
}
const text = (v: CellValue | undefined) => {
  const p = plain(v);
  return (p instanceof Date ? (isNaN(p.getTime()) ? '' : p.toISOString().slice(0, 10)) : p).trim();
};

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : '';
};
/** Tanggal → YYYY-MM-DD, kosong kalau tidak dikenali. Teks dibaca hari-bulan-tahun. */
export function parseDate(v: string | Date): string {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  const s = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/.exec(s);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[-/. ]+([a-z]+)[-/., ]+(\d{4})$/i.exec(s);
  if (m) return MONTHS[m[2].slice(0, 3).toLowerCase()] ? iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]) : '';
  // Nomor seri tanggal Excel (sel berformat angka/teks)
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Math.round((Math.floor(Number(s)) - 25569) * 864e5)).toISOString().slice(0, 10);
  return '';
}

function findHead(wb: Workbook): { ws: Worksheet; row: number; map: Map<number, Field> } | null {
  for (const ws of wb.worksheets) {
    for (let r = 1; r <= Math.min(ws.rowCount, 30); r++) {
      const map = new Map<number, Field>();
      ws.getRow(r).eachCell((c, i) => {
        const f = HEADS[norm(text(c.value))];
        if (f && ![...map.values()].includes(f)) map.set(i, f);
      });
      const got = [...map.values()];
      if (got.includes('name') && got.includes('due')) return { ws, row: r, map };
    }
  }
  return null;
}

export async function parseFile(file: File): Promise<ParsedFile> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('File harus berformat .xlsx. Kalau file Anda .xls atau .csv, simpan ulang sebagai Excel Workbook (.xlsx).');
  if (file.size > MAX_BYTES) throw new Error('Ukuran file maksimal 5 MB.');
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new Error('File tidak bisa dibaca. Pastikan file Excel tidak rusak atau dikunci password.'); }
  const head = findHead(wb);
  if (!head) throw new Error('Baris nama kolom tidak ditemukan. Pakai template yang diunduh dari sini dan jangan mengubah nama kolomnya.');

  const items: ImportItem[] = [];
  const examples: number[] = [];
  for (let r = head.row + 1; r <= head.ws.rowCount; r++) {
    const row = head.ws.getRow(r);
    const raw: Partial<Record<Field, CellValue>> = {};
    head.map.forEach((f, col) => { raw[f] = row.getCell(col).value; });
    const g = (f: Field) => text(raw[f]);
    if (![...head.map.values()].some(f => g(f))) continue;
    if (g('description').toLowerCase().includes('ini adalah baris contoh')) { examples.push(r); continue; }
    const due = plain(raw.due);
    const dueDate = parseDate(due);
    items.push({
      row: r, name: g('name'), division: g('division'), category: g('category'), provider: g('provider'),
      dueDate, dueText: g('due'), schedule: g('schedule'), channelEmail: g('channelEmail'), recipients: g('recipients'),
      channelTelegram: g('channelTelegram'), recurrence: g('recurrence'), description: g('description'),
    });
  }
  if (!items.length) {
    throw new Error(examples.length ? 'File hanya berisi baris contoh. Isi reminder di baris berikutnya, lalu unggah lagi.' : 'Belum ada reminder yang diisi di file ini.');
  }
  if (items.length > IMPORT_MAX) throw new Error(`File berisi ${items.length} reminder. Maksimal ${IMPORT_MAX} per file, jadi bagi menjadi beberapa file.`);
  return { items, examples };
}
