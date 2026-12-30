// Cetak rekap reminder ke PDF / Excel dengan kop UTSG (kiri) dan Leading With Us (kanan).
// Library berat (exceljs, jspdf) di-import dinamis supaya tidak ikut bundle utama.
import type { Reminder } from './types';

export type ExportStatus = 'ongoing' | 'done' | 'all';
export type ExportFormat = 'pdf' | 'xlsx';

export const STATUS_LABEL: Record<ExportStatus, string> = { ongoing: 'On going', done: 'Done', all: 'Semua (On going & Done)' };

export const matchStatus = (s: ExportStatus, r: Reminder) =>
  s === 'all' || (s === 'done' ? r.status === 'COMPLETED' : r.status !== 'COMPLETED');

export interface ExportMeta {
  status: ExportStatus;
  /** Teks baris "Pemilik : …" di kop */
  owner: string;
  /** Nama user yang mencetak */
  printedBy: string;
}

const HEAD = ['No.', 'No. Reminder', 'Nama Tugas', 'Unit Kerja', 'Kategori', 'Vendor / Provider', 'Jatuh Tempo', 'Sisa Hari',
  'Status', 'Berulang', 'Channel', 'Penerima Email', 'Dibuat Oleh', 'Selesai Terakhir'];
const XLSX_WIDTH = [6, 22, 44, 24, 22, 24, 13, 14, 16, 11, 16, 40, 20, 15];
const PDF_WIDTH = [8, 22, 42, 20, 18, 20, 16, 14, 15, 13, 15, 38, 18, 16]; // mm, total 275 = A4 landscape − margin

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const pad = (n: number) => String(n).padStart(2, '0');
/** YYYY-MM-DD → DD-MM-YYYY */
const dmy = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('-') : '-');

const statusText = (r: Reminder) => ({ ACTIVE: 'On going', IN_PROGRESS: 'On going (diproses)', PAUSED: 'On going (dijeda)', COMPLETED: 'Done' }[r.status] || r.status);

const sisaHari = (r: Reminder) => {
  if (r.status === 'COMPLETED' || r.daysLeft == null) return '-';
  if (r.daysLeft < 0) return `Lewat ${-r.daysLeft} hari`;
  if (r.daysLeft === 0) return 'Hari ini';
  return `${r.daysLeft} hari`;
};

const toRow = (r: Reminder, i: number) => [
  i + 1, r.uid, r.name, r.divisionName || '-', r.category || '-', r.provider || '-', dmy(r.dueDate), sisaHari(r),
  statusText(r), r.isRecurring ? (r.recurrenceType === 'MONTHLY' ? 'Bulanan' : 'Tahunan') : 'Tidak',
  [r.channelEmail && 'Email', r.channelTelegram && 'Telegram'].filter(Boolean).join(', ') || '-',
  r.recipients || '-', r.createdBy || '-', dmy(r.lastCompletedDate),
];

/** Waktu sekarang di WIB */
export function nowWib() {
  const j = new Date(Date.now() + 7 * 3600e3);
  const d = `${pad(j.getUTCDate())}-${pad(j.getUTCMonth() + 1)}-${j.getUTCFullYear()}`;
  const t = `${pad(j.getUTCHours())}:${pad(j.getUTCMinutes())}`;
  return { text: `${d} ${t}`, stamp: `${j.getUTCFullYear()}${pad(j.getUTCMonth() + 1)}${pad(j.getUTCDate())}-${pad(j.getUTCHours())}${pad(j.getUTCMinutes())}` };
}

export async function loadImage(src: string) {
  const blob = await (await fetch(src)).blob();
  const dataUrl = await new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result));
    fr.onerror = () => rej(new Error('Logo gagal dimuat.'));
    fr.readAsDataURL(blob);
  });
  const { width, height } = await new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('Logo gagal dimuat.'));
    im.src = dataUrl;
  });
  return { dataUrl, ratio: width / height };
}

export const logos = () => Promise.all([loadImage('/logo-usg.png'), loadImage('/leadwithus.png')]);

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportReminders(format: ExportFormat, rows: Reminder[], meta: ExportMeta) {
  const now = nowWib();
  const printed = `Dicetak ${now.text} WIB oleh ${meta.printedBy} dari menu Reminder.`;
  const name = `Data-Reminder_${meta.status === 'all' ? 'Semua' : meta.status === 'done' ? 'Done' : 'On-going'}_${now.stamp}`;
  const body = rows.map(toRow);
  if (format === 'xlsx') await toXlsx(body, meta, printed, name);
  else await toPdf(body, meta, printed, name);
}

async function toXlsx(body: (string | number)[][], meta: ExportMeta, printed: string, name: string) {
  const [{ default: ExcelJS }, [usg, lwu]] = await Promise.all([import('exceljs'), logos()]);
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.printedBy;
  wb.created = new Date();
  const ws = wb.addWorksheet('DATA REMINDER', {
    views: [{ state: 'frozen', ySplit: 9, showGridLines: false }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '9:9' },
  });
  const n = HEAD.length;
  ws.columns = XLSX_WIDTH.map(width => ({ width }));
  for (let i = 1; i <= 3; i++) ws.getRow(i).height = 18;

  // Logo: tinggi ±50px di baris 1–3
  const H = 50;
  ws.addImage(wb.addImage({ base64: usg.dataUrl, extension: 'png' }), { tl: { col: 0.1, row: 0.1 }, ext: { width: H * usg.ratio, height: H } });
  ws.addImage(wb.addImage({ base64: lwu.dataUrl, extension: 'png' }), { tl: { col: n - 1.9, row: 0.3 }, ext: { width: 44 * lwu.ratio, height: 44 } });

  const line = (r: number, text: string, size: number, bold: boolean, center = true) => {
    ws.mergeCells(r, 1, r, n);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.font = { name: 'Arial', size, bold };
    c.alignment = { horizontal: center ? 'center' : 'left', vertical: 'middle' };
  };
  line(4, 'DATA REMINDER', 14, true);
  line(5, `Status : ${STATUS_LABEL[meta.status]}`, 11, true);
  line(6, `Pemilik : ${meta.owner}`, 11, true);
  line(7, printed, 10, false, false);
  ws.getRow(4).height = 22;

  const border = { top: { style: 'thin' as const }, left: { style: 'thin' as const }, bottom: { style: 'thin' as const }, right: { style: 'thin' as const } };
  const head = ws.getRow(9);
  head.values = HEAD;
  head.height = 20;
  head.eachCell(c => {
    c.font = { name: 'Arial', size: 10, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7EAF0' } };
    c.border = border;
  });
  body.forEach((vals, i) => {
    const row = ws.getRow(10 + i);
    row.values = vals;
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { name: 'Arial', size: 10 };
      c.border = border;
      c.alignment = { vertical: 'top', wrapText: [3, 12].includes(col), horizontal: col === 1 ? 'right' : [7, 8, 10, 14].includes(col) ? 'center' : 'left' };
    });
  });
  if (body.length) ws.autoFilter = { from: { row: 9, column: 1 }, to: { row: 9 + body.length, column: n } };

  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: XLSX_MIME }), `${name}.xlsx`);
}

async function toPdf(body: (string | number)[][], meta: ExportMeta, printed: string, name: string) {
  const [{ jsPDF }, { autoTable }, [usg, lwu]] = await Promise.all([import('jspdf'), import('jspdf-autotable'), logos()]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const W = doc.internal.pageSize.getWidth();
  const M = 11;

  doc.addImage(usg.dataUrl, 'PNG', M, 7, 13 * usg.ratio, 13, 'usg', 'FAST');
  doc.addImage(lwu.dataUrl, 'PNG', W - M - 10 * lwu.ratio, 8, 10 * lwu.ratio, 10, 'lwu', 'FAST');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('DATA REMINDER', W / 2, 26, { align: 'center' });
  doc.setFontSize(10);
  doc.text(`Status : ${STATUS_LABEL[meta.status]}`, W / 2, 32, { align: 'center' });
  doc.text(doc.splitTextToSize(`Pemilik : ${meta.owner}`, W - 2 * M - 80), W / 2, 37, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(printed, M, 44);

  autoTable(doc, {
    head: [HEAD],
    body: body.length ? body : [[{ content: 'Tidak ada reminder.', colSpan: HEAD.length, styles: { halign: 'center' } }]],
    startY: 47,
    margin: { left: M, right: M, bottom: 12 },
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.2, lineColor: [0, 0, 0], lineWidth: 0.1, textColor: [0, 0, 0], overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: [231, 234, 240], fontStyle: 'bold', halign: 'center', valign: 'middle' },
    columnStyles: Object.fromEntries(PDF_WIDTH.map((w, i) => [i, { cellWidth: w, halign: i === 0 ? 'right' : [6, 7, 9, 13].includes(i) ? 'center' : 'left' }])),
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Halaman ${p} dari ${pages}`, W - M, doc.internal.pageSize.getHeight() - 6, { align: 'right' });
  }
  doc.save(`${name}.pdf`);
}
