import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { DigitalSignature, SpjDocumentPackage } from '../types/bos';
import {
  formatRupiah,
  formatTanggalIndonesia,
  hariIndonesia,
  parseIsoDateParts,
  terbilang,
} from './bosLogic';

export type SpjDocType = 'nota_pesanan' | 'bast' | 'kuitansi' | 'paket_lengkap';

async function dataUrlToPng(dataUrl: string, width = 260, height = 90): Promise<string | null> {
  if (!dataUrl) return null;
  if (dataUrl.startsWith('data:image/png') || dataUrl.startsWith('data:image/jpeg')) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function generateVerificationQr(spj: SpjDocumentPackage, docKind: string): Promise<string> {
  const payload = JSON.stringify({
    app: 'SI-BOS',
    doc: docKind,
    no:
      docKind === 'NOTA_PESANAN'
        ? spj.nomorNotaPesanan
        : docKind === 'BAST'
          ? spj.nomorBast
          : spj.nomorKuitansi,
    hash: spj.documentHash,
    status: spj.status,
    sekolah: spj.sekolah.npsn,
    nilai: spj.jumlahBruto,
  });
  return QRCode.toDataURL(payload, {
    width: 140,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });
}

function drawKopSurat(doc: jsPDF, spj: SpjDocumentPackage): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const s = spj.sekolah;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(s.kopDinas.toUpperCase(), pageWidth / 2, 16, { align: 'center' });

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(s.namaSekolah.toUpperCase(), pageWidth / 2, 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const addressParts = [
    s.alamat,
    s.kecamatan && !/kec\./i.test(s.alamat) ? `Kec. ${s.kecamatan}` : '',
    s.kabupaten,
    [s.provinsi, s.kodePos].filter((x) => x && x !== '-').join(' '),
  ].filter((x) => x && x !== '-');
  const contactParts = [
    `NPSN: ${s.npsn}`,
    s.telepon && s.telepon !== '-' ? `Telp: ${s.telepon}` : '',
    s.email && s.email !== '-' ? `Email: ${s.email}` : '',
  ].filter(Boolean);

  doc.text(addressParts.join(', '), pageWidth / 2, 27, { align: 'center' });
  doc.text(contactParts.join('  |  '), pageWidth / 2, 31.5, { align: 'center' });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.8);
  doc.line(15, 34.5, pageWidth - 15, 34.5);
  doc.setLineWidth(0.25);
  doc.line(15, 35.6, pageWidth - 15, 35.6);

  return 42;
}

function drawItemsTable(
  doc: jsPDF,
  spj: SpjDocumentPackage,
  startY: number
): number {
  const cols = [
    { label: 'No', x: 15, w: 10, align: 'center' as const },
    { label: 'Uraian Barang / Jasa', x: 25, w: 68, align: 'left' as const },
    { label: 'Spesifikasi', x: 93, w: 36, align: 'left' as const },
    { label: 'Vol', x: 129, w: 16, align: 'center' as const },
    { label: 'Harga Satuan', x: 145, w: 25, align: 'right' as const },
    { label: 'Jumlah', x: 170, w: 25, align: 'right' as const },
  ];

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.rect(15, startY, 180, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  for (const c of cols) {
    const tx =
      c.align === 'center'
        ? c.x + c.w / 2
        : c.align === 'right'
          ? c.x + c.w - 2
          : c.x + 2;
    doc.text(c.label, tx, startY + 5.3, { align: c.align });
  }

  let y = startY + 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  spj.items.forEach((item, index) => {
    const nameLines = doc.splitTextToSize(item.namaBarang, 64) as string[];
    const specLines = doc.splitTextToSize(item.spesifikasi || '-', 32) as string[];
    const rowLines = Math.max(nameLines.length, specLines.length, 1);
    const rowHeight = Math.max(8, rowLines * 4.2 + 3);

    doc.setDrawColor(203, 213, 225);
    doc.rect(15, y, 180, rowHeight);

    let cx = 15;
    for (let i = 0; i < cols.length - 1; i++) {
      cx += cols[i].w;
      doc.line(cx, y, cx, y + rowHeight);
    }

    doc.setTextColor(15, 23, 42);
    doc.text(String(index + 1), 20, y + 5, { align: 'center' });
    doc.text(nameLines, 27, y + 4.8);
    doc.setTextColor(71, 85, 105);
    doc.text(specLines, 95, y + 4.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${item.volume} ${item.satuan}`, 137, y + 5, { align: 'center' });
    doc.text(formatRupiah(item.hargaSatuan), 168, y + 5, { align: 'right' });
    doc.text(formatRupiah(item.jumlah), 193, y + 5, { align: 'right' });

    y += rowHeight;
  });

  // Total row
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.rect(15, y, 180, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL NILAI TRANSAKSI', 166, y + 5.3, { align: 'right' });
  doc.text(formatRupiah(spj.jumlahBruto), 193, y + 5.3, { align: 'right' });

  return y + 12;
}

async function drawSignatureBlock(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  title: string,
  name: string,
  nip: string,
  sig?: DigitalSignature
) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + width / 2, y, { align: 'center' });

  if (sig?.signatureDataUrl) {
    const png = await dataUrlToPng(sig.signatureDataUrl);
    if (png) {
      doc.addImage(png, 'PNG', x + (width - 42) / 2, y + 3, 42, 16);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(13, 148, 136);
    doc.text(`TTE: ${sig.verificationCode}`, x + width / 2, y + 21, { align: 'center' });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(name, x + width / 2, y + 26, { align: 'center' });
  doc.setLineWidth(0.2);
  doc.line(x + 8, y + 27, x + width - 8, y + 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(nip && nip !== '-' ? `NIP. ${nip}` : 'Rekanan / Penyedia', x + width / 2, y + 31, {
    align: 'center',
  });
}

async function drawTteFooter(
  doc: jsPDF,
  spj: SpjDocumentPackage,
  qrDataUrl: string,
  docLabel: string
) {
  const pageHeight = doc.internal.pageSize.getHeight();
  const y = pageHeight - 28;
  doc.setDrawColor(226, 232, 240);
  doc.line(15, y - 3, 195, y - 3);
  doc.addImage(qrDataUrl, 'PNG', 15, y, 18, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Verifikasi Tanda Tangan Digital (${docLabel})`, 36, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(`Sidik Dokumen: ${spj.documentHash}  |  Kode Kegiatan: ${spj.kodeKegiatan}  |  Rekening: ${spj.kodeRekening}`, 36, y + 9);
  doc.text(
    `Status Verifikasi: ${spj.status === 'terverifikasi' ? 'TERVERIFIKASI & SAH DICETAK' : spj.status.toUpperCase()}`,
    36,
    y + 13.5
  );
}

async function renderNotaPesananPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('NOTA PESANAN BARANG / JASA', pageWidth / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Nomor: ${spj.nomorNotaPesanan}`, pageWidth / 2, y + 5, { align: 'center' });

  y += 14;
  doc.setFontSize(8.5);
  doc.text(`Tanggal Pesanan : ${formatTanggalIndonesia(spj.tanggalNotaPesanan)}`, 15, y);
  doc.text(`Batas Pengiriman : ${formatTanggalIndonesia(spj.batasPengiriman)}`, 125, y);
  y += 6;
  doc.text('Kepada Yth.', 15, y);
  y += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.text(spj.penerima, 15, y);
  doc.setFont('helvetica', 'normal');
  y += 4.5;
  doc.text(spj.alamatPenerima, 15, y);
  y += 7;
  doc.text(
    `Mohon dikirimkan barang/jasa untuk keperluan ${spj.uraianKegiatan} (Dana BOS ${spj.sekolah.tahunAnggaran}) dengan rincian:`,
    15,
    y,
    { maxWidth: 180 }
  );

  y += 10;
  y = drawItemsTable(doc, spj, y);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.text(`Terbilang: ${spj.terbilang}`, 15, y);
  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.text(
    'Pembayaran dilakukan secara non-tunai/tunai setelah barang/jasa diterima dalam kondisi baik dan lengkap sesuai BAST.',
    15,
    y,
    { maxWidth: 180 }
  );

  y += 14;
  await drawSignatureBlock(
    doc,
    18,
    y,
    70,
    'Pemesan / Kepala Sekolah,',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah,
    spj.signatures.kepalaSekolah
  );
  await drawSignatureBlock(
    doc,
    118,
    y,
    70,
    'Bendahara Dana BOS,',
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara,
    spj.signatures.bendahara
  );

  const qr = await generateVerificationQr(spj, 'NOTA_PESANAN');
  await drawTteFooter(doc, spj, qr, 'Nota Pesanan');
}

async function renderBastPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('BERITA ACARA SERAH TERIMA BARANG / JASA', pageWidth / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Nomor: ${spj.nomorBast}`, pageWidth / 2, y + 5, { align: 'center' });

  y += 13;
  const parts = parseIsoDateParts(spj.tanggalBast);
  const hari = hariIndonesia(spj.tanggalBast);
  const tanggalTeks = formatTanggalIndonesia(spj.tanggalBast);

  doc.setFontSize(8.5);
  const pembuka = `Pada hari ini ${hari}, tanggal ${tanggalTeks} (tahun ${parts.year}), kami yang bertanda tangan di bawah ini:`;
  doc.text(pembuka, 15, y, { maxWidth: 180 });
  y += 9;

  doc.text(`1. Nama / Penyedia : ${spj.penerima}`, 18, y);
  y += 4.5;
  doc.text(`   Alamat          : ${spj.alamatPenerima}`, 18, y);
  y += 4.5;
  doc.text('   Selanjutnya disebut sebagai PIHAK PERTAMA (Yang Menyerahkan).', 18, y);
  y += 7;

  doc.text(`2. Nama / Jabatan  : ${spj.sekolah.namaPengurusBarang} / Pengurus Barang ${spj.sekolah.namaSekolah}`, 18, y);
  y += 4.5;
  doc.text(`   NIP             : ${spj.sekolah.nipPengurusBarang}`, 18, y);
  y += 4.5;
  doc.text('   Selanjutnya disebut sebagai PIHAK KEDUA (Yang Menerima).', 18, y);
  y += 8;

  doc.text(
    `Berdasarkan Nota Pesanan Nomor ${spj.nomorNotaPesanan}, PIHAK PERTAMA menyerahkan kepada PIHAK KEDUA barang/jasa dalam keadaan baik, lengkap, dan sesuai spesifikasi sebagai berikut:`,
    15,
    y,
    { maxWidth: 180 }
  );

  y += 10;
  y = drawItemsTable(doc, spj, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Demikian Berita Acara Serah Terima ini dibuat untuk dipergunakan sebagai dasar pembayaran dana BOS.',
    15,
    y,
    { maxWidth: 180 }
  );

  y += 12;
  await drawSignatureBlock(
    doc,
    16,
    y,
    56,
    'PIHAK PERTAMA (Penyedia),',
    spj.penerima,
    '-',
    spj.signatures.penyedia
  );
  await drawSignatureBlock(
    doc,
    77,
    y,
    56,
    'PIHAK KEDUA (Penerima),',
    spj.sekolah.namaPengurusBarang,
    spj.sekolah.nipPengurusBarang,
    spj.signatures.bendahara
  );
  await drawSignatureBlock(
    doc,
    138,
    y,
    56,
    'Mengetahui, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah,
    spj.signatures.kepalaSekolah
  );

  const qr = await generateVerificationQr(spj, 'BAST');
  await drawTteFooter(doc, spj, qr, 'BAST');
}

async function renderKuitansiPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('KUITANSI / BUKTI PEMBAYARAN', pageWidth / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Nomor: ${spj.nomorKuitansi}   |   No. BKU: ${spj.noBuktiBku}   |   Kode Rek: ${spj.kodeRekening}`,
    pageWidth / 2,
    y + 5,
    { align: 'center' }
  );

  y += 13;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(15, y, 180, 62);

  let ky = y + 8;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Sudah Terima Dari', 20, ky);
  doc.text(':', 58, ky);
  doc.setFont('helvetica', 'bold');
  doc.text(`Bendahara Dana BOS ${spj.sekolah.namaSekolah}`, 62, ky);

  ky += 8;
  doc.setFont('helvetica', 'normal');
  doc.text('Uang Sejumlah', 20, ky);
  doc.text(':', 58, ky);
  doc.setFillColor(241, 245, 249);
  doc.rect(62, ky - 4.5, 128, 11, 'F');
  doc.setFont('helvetica', 'bolditalic');
  doc.text(spj.terbilang, 64, ky + 1, { maxWidth: 124 });

  ky += 14;
  doc.setFont('helvetica', 'normal');
  doc.text('Untuk Pembayaran', 20, ky);
  doc.text(':', 58, ky);
  doc.text(spj.uraianKegiatan, 62, ky, { maxWidth: 128 });

  ky += 13;
  doc.setDrawColor(203, 213, 225);
  doc.line(20, ky, 190, ky);
  ky += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Jumlah Bruto : ${formatRupiah(spj.jumlahBruto)}`, 20, ky);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const pajakTotal = spj.ppn + spj.pph21 + spj.pph22 + spj.pph23;
  doc.text(
    `Pajak (PPN: ${formatRupiah(spj.ppn)} | PPh22: ${formatRupiah(spj.pph22)} | PPh23: ${formatRupiah(spj.pph23)})`,
    20,
    ky + 5.5
  );
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Dibayar Netto : ${formatRupiah(spj.jumlahNetto)} ${pajakTotal > 0 ? `(Potongan Pajak ${formatRupiah(pajakTotal)})` : ''}`,
    20,
    ky + 11
  );

  y += 72;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `${spj.sekolah.kabupaten}, ${formatTanggalIndonesia(spj.tanggalKuitansi)}`,
    140,
    y
  );
  y += 6;

  await drawSignatureBlock(
    doc,
    16,
    y,
    56,
    'Mengetahui, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah,
    spj.signatures.kepalaSekolah
  );
  await drawSignatureBlock(
    doc,
    77,
    y,
    56,
    'Lunas Dibayar, Bendahara BOS',
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara,
    spj.signatures.bendahara
  );
  await drawSignatureBlock(
    doc,
    138,
    y,
    56,
    'Yang Menerima,',
    spj.penerima,
    '-',
    spj.signatures.penyedia
  );

  const qr = await generateVerificationQr(spj, 'KUITANSI');
  await drawTteFooter(doc, spj, qr, 'Kuitansi');
}

export async function buildSpjPdf(
  spj: SpjDocumentPackage,
  kind: SpjDocType
): Promise<{ doc: jsPDF; base64: string; fileName: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  if (kind === 'nota_pesanan') {
    await renderNotaPesananPage(doc, spj);
  } else if (kind === 'bast') {
    await renderBastPage(doc, spj);
  } else if (kind === 'kuitansi') {
    await renderKuitansiPage(doc, spj);
  } else {
    await renderNotaPesananPage(doc, spj);
    doc.addPage('a4', 'portrait');
    await renderBastPage(doc, spj);
    doc.addPage('a4', 'portrait');
    await renderKuitansiPage(doc, spj);
  }

  const safeCode = spj.noBuktiBku.replace(/[^a-zA-Z0-9_-]/g, '-');
  const fileName =
    kind === 'paket_lengkap'
      ? `SPJ-Lengkap-${safeCode}.pdf`
      : `${kind.toUpperCase()}-${safeCode}.pdf`;
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';

  return { doc, base64, fileName };
}

export function generateSampleBkuPdf(): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('BUKU KAS UMUM (BKU) DANA BOS REGULER - TAHAP 1 2026', 15, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('SDN 01 Harapan Nusantara (NPSN: 20109988) - Format ARKAS', 15, 24);
  doc.line(15, 27, 282, 27);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  const rows = [
    '15-03-2026 | BKU-005 | 03.03.01 | 5.1.02.01.0001 | Belanja Spidol & Penghapus Kelas | Toko ATK Cerdas | Rp 1.450.000',
    '18-03-2026 | BKU-006 | 06.07.01 | 5.1.02.02.0005 | Langganan Internet Fiber Maret | PT Telkom Edukasi | Rp 1.250.000',
    '22-03-2026 | BKU-007 | 05.05.01 | 5.2.05.01.0001 | Pengadaan Rak Buku Perpustakaan | CV Karya Furnitur | Rp 3.885.000',
  ];
  let y = 36;
  for (const r of rows) {
    doc.text(r, 15, y);
    y += 10;
  }
  doc.save('Contoh-BKU-ARKAS-2026.pdf');
}

export function generateSampleRapbsPdf(): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('RAPBS / RKAS DANA BOS REGULER TAHUN ANGGARAN 2026', 15, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('SDN 01 Harapan Nusantara (NPSN: 20109988)', 15, 24);
  doc.line(15, 27, 282, 27);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  const rows = [
    '07.12.01 | 5.1.02.04.0001 | Ekstrakurikuler Pramuka & Seni | Pengadaan Perlengkapan Lomba Siswa | Rp 6.500.000',
    '04.06.01 | 5.1.02.01.0012 | Kebersihan & UKS Sekolah | Belanja Alat Kesehatan UKS & Disinfektan | Rp 4.200.000',
  ];
  let y = 36;
  for (const r of rows) {
    doc.text(r, 15, y);
    y += 10;
  }
  doc.save('Contoh-RAPBS-2026.pdf');
}
