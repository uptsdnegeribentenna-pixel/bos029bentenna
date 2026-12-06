import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { DigitalSignature, FakturFormat, SpjDocumentPackage } from '../types/bos';
import {
  extractKuitansiShortNumber,
  formatRupiah,
  formatRupiahDot,
  formatTanggalIndonesia,
  formatTanggalSlash,
  hariIndonesia,
  parseIsoDateParts,
  resolveFakturFormat,
  resolveNomorFaktur,
  splitKopDinasLines,
  terbilang,
} from './bosLogic';

export type SpjDocType = 'nota_pesanan' | 'faktur' | 'bast' | 'kuitansi' | 'paket_lengkap';

// Standar margin cetak 2,54 cm = 25,4 mm pada seluruh sisi halaman
export const PDF_MARGIN_MM = 25.4;

async function dataUrlToPng(dataUrl: string, width = 260, height = 90): Promise<string | null> {
  if (!dataUrl) return null;
  if (dataUrl.startsWith('data:image/png') || dataUrl.startsWith('data:image/jpeg')) {
    return dataUrl;
  }
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return null;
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
        : docKind === 'FAKTUR_BELANJA' ||
            docKind === 'DAFTAR_HONORARIUM' ||
            docKind === 'DAFTAR_SPPD'
          ? resolveNomorFaktur(spj)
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

async function drawKopSurat(doc: jsPDF, spj: SpjDocumentPackage): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const topY = PDF_MARGIN_MM;
  const s = spj.sekolah;
  const [kopLine1, kopLine2] = splitKopDinasLines(s);

  const logoSize = 18;
  if (s.logoKiri) {
    const leftImg = await dataUrlToPng(s.logoKiri, 180, 180);
    if (leftImg) {
      doc.addImage(leftImg, 'PNG', leftX, topY, logoSize, logoSize);
    }
  }
  if (s.logoKanan) {
    const rightImg = await dataUrlToPng(s.logoKanan, 180, 180);
    if (rightImg) {
      doc.addImage(rightImg, 'PNG', rightX - logoSize, topY, logoSize, logoSize);
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(kopLine1, pageWidth / 2, topY + 3, { align: 'center' });
  doc.text(kopLine2, pageWidth / 2, topY + 7.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(s.namaSekolah.toUpperCase(), pageWidth / 2, topY + 12.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const addrLine1 = [
    s.alamat,
    s.kecamatan && !/kec\./i.test(s.alamat) ? `Kecamatan ${s.kecamatan}` : '',
  ]
    .filter((x) => x && x !== '-')
    .join(', ');
  const addrLine2 = [
    s.kabupaten,
    s.provinsi,
    s.kodePos && s.kodePos !== '-' ? `Kode Pos : ${s.kodePos}` : '',
  ]
    .filter((x) => x && x !== '-')
    .join(', ');

  if (addrLine1) {
    doc.text(`Alamat : ${addrLine1}`, pageWidth / 2, topY + 17, { align: 'center' });
  }
  if (addrLine2) {
    doc.text(addrLine2, pageWidth / 2, topY + 20.8, { align: 'center' });
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.9);
  doc.line(leftX, topY + 23.5, rightX, topY + 23.5);
  doc.setLineWidth(0.3);
  doc.line(leftX, topY + 24.6, rightX, topY + 24.6);

  return topY + 31.5;
}

function drawItemsTable(
  doc: jsPDF,
  spj: SpjDocumentPackage,
  startY: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const contentWidth = pageWidth - PDF_MARGIN_MM * 2; // 159.2 mm pada A4
  const maxContentBottomY = pageHeight - PDF_MARGIN_MM - 22;

  const cols = [
    { label: 'No', x: leftX, w: 8, align: 'center' as const },
    { label: 'Uraian Barang / Jasa', x: leftX + 8, w: 54.2, align: 'left' as const },
    { label: 'Spesifikasi', x: leftX + 62.2, w: 31, align: 'left' as const },
    { label: 'Vol', x: leftX + 93.2, w: 18, align: 'center' as const },
    { label: 'Harga Satuan', x: leftX + 111.2, w: 24, align: 'right' as const },
    { label: 'Jumlah', x: leftX + 135.2, w: 24, align: 'right' as const },
  ];

  const drawTableHeader = (headerY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(leftX, headerY, contentWidth, 8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    for (const c of cols) {
      const tx =
        c.align === 'center'
          ? c.x + c.w / 2
          : c.align === 'right'
            ? c.x + c.w - 2
            : c.x + 2;
      doc.text(c.label, tx, headerY + 5.3, { align: c.align });
    }
    return headerY + 8;
  };

  let y = drawTableHeader(startY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);

  spj.items.forEach((item, index) => {
    const nameLines = doc.splitTextToSize(item.namaBarang, cols[1].w - 4) as string[];
    const specLines = doc.splitTextToSize(item.spesifikasi || '-', cols[2].w - 4) as string[];
    const volLines = doc.splitTextToSize(`${item.volume} ${item.satuan}`, cols[3].w - 2) as string[];
    const rowLines = Math.max(nameLines.length, specLines.length, volLines.length, 1);
    const rowHeight = Math.max(8, rowLines * 4.0 + 3);

    if (y + rowHeight > maxContentBottomY) {
      doc.addPage('a4', 'portrait');
      y = drawTableHeader(PDF_MARGIN_MM);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
    }

    doc.setDrawColor(203, 213, 225);
    doc.rect(leftX, y, contentWidth, rowHeight);

    let cx = leftX;
    for (let i = 0; i < cols.length - 1; i++) {
      cx += cols[i].w;
      doc.line(cx, y, cx, y + rowHeight);
    }

    doc.setTextColor(15, 23, 42);
    doc.text(String(index + 1), cols[0].x + cols[0].w / 2, y + 5, { align: 'center' });
    doc.text(nameLines, cols[1].x + 2, y + 4.8);
    doc.setTextColor(71, 85, 105);
    doc.text(specLines, cols[2].x + 2, y + 4.8);
    doc.setTextColor(15, 23, 42);
    doc.text(volLines, cols[3].x + cols[3].w / 2, y + 4.8, { align: 'center' });
    doc.text(formatRupiah(item.hargaSatuan), cols[4].x + cols[4].w - 2, y + 5, { align: 'right' });
    doc.text(formatRupiah(item.jumlah), cols[5].x + cols[5].w - 2, y + 5, { align: 'right' });

    y += rowHeight;
  });

  if (y + 8 > maxContentBottomY) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM;
  }

  // Total row
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.rect(leftX, y, contentWidth, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('TOTAL NILAI TRANSAKSI', cols[4].x + cols[4].w - 2, y + 5.3, { align: 'right' });
  doc.text(formatRupiah(spj.jumlahBruto), cols[5].x + cols[5].w - 2, y + 5.3, { align: 'right' });

  return y + 11;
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
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + width / 2, y, { align: 'center' });

  if (sig?.signatureDataUrl) {
    const png = await dataUrlToPng(sig.signatureDataUrl);
    if (png) {
      doc.addImage(png, 'PNG', x + (width - 38) / 2, y + 3, 38, 15);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(13, 148, 136);
    doc.text(`TTE: ${sig.verificationCode}`, x + width / 2, y + 20.5, { align: 'center' });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(name, x + width / 2, y + 25.5, { align: 'center', maxWidth: width - 2 });
  doc.setLineWidth(0.2);
  doc.line(x + 4, y + 26.5, x + width - 4, y + 26.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(71, 85, 105);
  doc.text(nip && nip !== '-' ? `NIP. ${nip}` : 'Rekanan / Penyedia', x + width / 2, y + 30.5, {
    align: 'center',
  });
}

async function drawTteFooter(
  doc: jsPDF,
  spj: SpjDocumentPackage,
  qrDataUrl: string,
  docLabel: string
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const qrSize = 16;
  const y = pageHeight - PDF_MARGIN_MM - qrSize;

  doc.setDrawColor(226, 232, 240);
  doc.line(leftX, y - 2.5, rightX, y - 2.5);
  doc.addImage(qrDataUrl, 'PNG', leftX, y, qrSize, qrSize);

  const textX = leftX + qrSize + 3;
  const maxTextW = rightX - textX;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Verifikasi Tanda Tangan Digital (${docLabel})`, textX, y + 3.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Sidik Dokumen: ${spj.documentHash}  |  Kode Kegiatan: ${spj.kodeKegiatan}  |  Rekening: ${spj.kodeRekening}`,
    textX,
    y + 8.5,
    { maxWidth: maxTextW }
  );
  doc.text(
    `Status Verifikasi: ${spj.status === 'terverifikasi' ? 'TERVERIFIKASI & SAH DICETAK' : spj.status.toUpperCase()}`,
    textX,
    y + 13
  );
}

async function renderNotaPesananPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = await drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('NOTA PESANAN BARANG / JASA', pageWidth / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(`Nomor: ${spj.nomorNotaPesanan}`, pageWidth / 2, y + 4.8, { align: 'center' });

  y += 12;
  doc.setFontSize(8.3);
  doc.text(`Tanggal Pesanan : ${formatTanggalIndonesia(spj.tanggalNotaPesanan)}`, leftX, y);
  doc.text(`Batas Pengiriman : ${formatTanggalIndonesia(spj.batasPengiriman)}`, rightX, y, {
    align: 'right',
  });
  y += 5.5;
  doc.text('Kepada Yth.', leftX, y);
  y += 4.3;
  doc.setFont('helvetica', 'bold');
  doc.text(spj.penerima, leftX, y, { maxWidth: contentWidth });
  doc.setFont('helvetica', 'normal');
  y += 4.3;
  doc.text(spj.alamatPenerima, leftX, y, { maxWidth: contentWidth });
  y += 6.5;
  doc.text(
    `Mohon dikirimkan barang/jasa untuk keperluan ${spj.uraianKegiatan} (Dana BOS ${spj.sekolah.tahunAnggaran}) dengan rincian:`,
    leftX,
    y,
    { maxWidth: contentWidth }
  );

  y += 9.5;
  y = drawItemsTable(doc, spj, y);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.3);
  doc.text(`Terbilang: ${spj.terbilang}`, leftX, y, { maxWidth: contentWidth });
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.text(
    'Pembayaran dilakukan secara non-tunai/tunai setelah barang/jasa diterima dalam kondisi baik dan lengkap sesuai BAST.',
    leftX,
    y,
    { maxWidth: contentWidth }
  );

  y += 12;
  if (y + 34 > pageHeight - PDF_MARGIN_MM - 20) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  await drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Pemesan / Kepala Sekolah,',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah,
    spj.signatures.kepalaSekolah
  );
  await drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    'Bendahara Dana BOS,',
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara,
    spj.signatures.bendahara
  );

  const qr = await generateVerificationQr(spj, 'NOTA_PESANAN');
  await drawTteFooter(doc, spj, qr, 'Nota Pesanan');
}

async function renderBastPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = await drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('BERITA ACARA SERAH TERIMA BARANG / JASA', pageWidth / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(`Nomor: ${spj.nomorBast}`, pageWidth / 2, y + 4.8, { align: 'center' });

  y += 11.5;
  const parts = parseIsoDateParts(spj.tanggalBast);
  const hari = hariIndonesia(spj.tanggalBast);
  const tanggalTeks = formatTanggalIndonesia(spj.tanggalBast);

  doc.setFontSize(8.3);
  const pembuka = `Pada hari ini ${hari}, tanggal ${tanggalTeks} (tahun ${parts.year}), kami yang bertanda tangan di bawah ini:`;
  doc.text(pembuka, leftX, y, { maxWidth: contentWidth });
  y += 8.5;

  doc.text(`1. Nama / Penyedia : ${spj.penerima}`, leftX + 2, y, { maxWidth: contentWidth - 2 });
  y += 4.3;
  doc.text(`   Alamat          : ${spj.alamatPenerima}`, leftX + 2, y, {
    maxWidth: contentWidth - 2,
  });
  y += 4.3;
  doc.text('   Selanjutnya disebut sebagai PIHAK PERTAMA (Yang Menyerahkan).', leftX + 2, y, {
    maxWidth: contentWidth - 2,
  });
  y += 6.5;

  doc.text(
    `2. Nama / Jabatan  : ${spj.sekolah.namaPengurusBarang} / Pengurus Barang ${spj.sekolah.namaSekolah}`,
    leftX + 2,
    y,
    { maxWidth: contentWidth - 2 }
  );
  y += 4.3;
  doc.text(`   NIP             : ${spj.sekolah.nipPengurusBarang}`, leftX + 2, y, {
    maxWidth: contentWidth - 2,
  });
  y += 4.3;
  doc.text('   Selanjutnya disebut sebagai PIHAK KEDUA (Yang Menerima).', leftX + 2, y, {
    maxWidth: contentWidth - 2,
  });
  y += 7.5;

  doc.text(
    `Berdasarkan Nota Pesanan Nomor ${spj.nomorNotaPesanan}, PIHAK PERTAMA menyerahkan kepada PIHAK KEDUA barang/jasa dalam keadaan baik, lengkap, dan sesuai spesifikasi sebagai berikut:`,
    leftX,
    y,
    { maxWidth: contentWidth }
  );

  y += 9.5;
  y = drawItemsTable(doc, spj, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.text(
    'Demikian Berita Acara Serah Terima ini dibuat untuk dipergunakan sebagai dasar pembayaran dana BOS.',
    leftX,
    y,
    { maxWidth: contentWidth }
  );

  y += 10.5;
  if (y + 34 > pageHeight - PDF_MARGIN_MM - 20) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  const colW = 51;
  const colGap = (contentWidth - colW * 3) / 2;
  await drawSignatureBlock(
    doc,
    leftX,
    y,
    colW,
    'PIHAK PERTAMA (Penyedia),',
    spj.penerima,
    '-',
    spj.signatures.penyedia
  );
  await drawSignatureBlock(
    doc,
    leftX + colW + colGap,
    y,
    colW,
    'PIHAK KEDUA (Penerima),',
    spj.sekolah.namaPengurusBarang,
    spj.sekolah.nipPengurusBarang,
    spj.signatures.bendahara
  );
  await drawSignatureBlock(
    doc,
    rightX - colW,
    y,
    colW,
    'Mengetahui, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah,
    spj.signatures.kepalaSekolah
  );

  const qr = await generateVerificationQr(spj, 'BAST');
  await drawTteFooter(doc, spj, qr, 'BAST');
}

function drawDashedLine(doc: jsPDF, x1: number, y: number, x2: number) {
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.setLineDashPattern([1.6, 1.2], 0);
  doc.line(x1, y, x2, y);
  doc.setLineDashPattern([], 0);
}

async function renderKuitansiPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = await drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const s = spj.sekolah;

  // Title: K U I T A N S I
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('K U I T A N S I', pageWidth / 2, y + 1, { align: 'center' });

  // Top-left metadata block
  y += 11;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const metaRows: Array<[string, string]> = [
    ['Nomor', extractKuitansiShortNumber(spj.nomorKuitansi, spj.noBuktiBku)],
    ['Tahun Anggaran', s.tahunAnggaran],
    ['Nomor Bukti', spj.noBuktiBku],
    ['Kode Rekening', spj.kodeRekening],
  ];
  for (const [label, val] of metaRows) {
    doc.text(label, leftX, y);
    doc.text(':', leftX + 30, y);
    doc.text(val, leftX + 34, y);
    y += 4.8;
  }
  drawDashedLine(doc, leftX, y - 1.5, leftX + 70);

  // Body lines with dashed underlines
  y += 8.5;
  doc.setFontSize(9);
  const colonX = leftX + 34;
  const valX = leftX + 38;
  const valMaxW = rightX - valX - 2;

  doc.text('Telah terima dari', leftX, y);
  doc.text(':', colonX, y);
  doc.text(`Bendahara BOS ${s.namaSekolah}`, valX, y, { maxWidth: valMaxW });
  drawDashedLine(doc, valX, y + 1.8, rightX);

  y += 8.5;
  doc.text('Uang sejumlah', leftX, y);
  doc.text(':', colonX, y);
  doc.setFont('helvetica', 'bolditalic');
  const terbilangLines = doc.splitTextToSize(spj.terbilang, valMaxW) as string[];
  doc.text(terbilangLines, valX, y);
  const terbilangEndY = y + (terbilangLines.length - 1) * 4.4 + 1.8;
  drawDashedLine(doc, valX, terbilangEndY, rightX);

  y = terbilangEndY + 6.5;
  doc.setFont('helvetica', 'normal');
  doc.text('Untuk Pembayaran', leftX, y);
  doc.text(':', colonX, y);
  const uraianLines = doc.splitTextToSize(spj.uraianKegiatan, valMaxW) as string[];
  doc.text(uraianLines, valX, y);
  const uraianEndY = y + (uraianLines.length - 1) * 4.5 + 1.8;
  drawDashedLine(doc, valX, uraianEndY, rightX);

  // Skewed Parallelogram Amount Box: Terbilang : [ Rp. 2.500.000 ]
  y = uraianEndY + 11;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Terbilang', leftX, y + 6);
  doc.text(':', leftX + 19, y + 6);

  const boxX = leftX + 24;
  const boxW = 46;
  const boxH = 9.5;
  const skew = 2.6;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.lines(
    [
      [boxW, 0],
      [-skew, boxH],
      [-boxW, 0],
    ],
    boxX + skew,
    y,
    [1, 1],
    'S',
    true
  );
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(11);
  doc.text(formatRupiahDot(spj.jumlahBruto), boxX + boxW / 2 + skew / 2, y + 6.4, {
    align: 'center',
  });

  // 3-Column Signatures within 25.4 mm margins (contentWidth = 159.2 mm)
  y += 20;
  const col1X = leftX;
  const col2X = leftX + 54;
  const col3X = leftX + 109;

  const kotaTtd = (s.kecamatan || s.kabupaten || '')
    .replace(/^(Kecamatan|Kec\.)\s+/i, '')
    .replace(/^Kab\.\s*/i, '');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${kotaTtd}, ${formatTanggalSlash(spj.tanggalKuitansi)}`, col3X, y);

  y += 7.5;
  doc.text('Setuju bayar', col1X, y);
  doc.text(/UPT/i.test(s.namaSekolah) ? 'Kepala UPT,' : 'Kepala Sekolah,', col1X, y + 4.5);

  doc.text(
    `Lunas Bayar : ${formatTanggalSlash(spj.tanggalLunasBayar || spj.tanggalKuitansi)}`,
    col2X,
    y
  );
  doc.text('Bendahara BOSP,', col2X, y + 4.5);

  doc.text('Yang Menerima,', col3X, y + 4.5);

  // Render embedded digital signatures if present
  const sigTopY = y + 6.5;
  if (spj.signatures.kepalaSekolah?.signatureDataUrl) {
    const img = await dataUrlToPng(spj.signatures.kepalaSekolah.signatureDataUrl);
    if (img) doc.addImage(img, 'PNG', col1X, sigTopY, 36, 14);
  }
  if (spj.signatures.bendahara?.signatureDataUrl) {
    const img = await dataUrlToPng(spj.signatures.bendahara.signatureDataUrl);
    if (img) doc.addImage(img, 'PNG', col2X, sigTopY, 36, 14);
  }
  if (spj.signatures.penyedia?.signatureDataUrl) {
    const img = await dataUrlToPng(spj.signatures.penyedia.signatureDataUrl);
    if (img) doc.addImage(img, 'PNG', col3X, sigTopY, 36, 14);
  }

  const nameY = y + 25.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(s.namaKepalaSekolah, col1X, nameY, { maxWidth: 48 });
  doc.setLineWidth(0.35);
  doc.line(
    col1X,
    nameY + 1,
    col1X + Math.min(48, Math.max(36, doc.getTextWidth(s.namaKepalaSekolah))),
    nameY + 1
  );

  doc.text(s.namaBendahara, col2X, nameY, { maxWidth: 48 });
  doc.line(
    col2X,
    nameY + 1,
    col2X + Math.min(48, Math.max(36, doc.getTextWidth(s.namaBendahara))),
    nameY + 1
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text(spj.penerima, col3X, nameY, { maxWidth: rightX - col3X });
  drawDashedLine(doc, col3X, nameY + 1.4, rightX);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`NIP. ${s.nipKepalaSekolah}`, col1X, nameY + 4.8);
  doc.text(`NIP. ${s.nipBendahara}`, col2X, nameY + 4.8);

  const qr = await generateVerificationQr(spj, 'KUITANSI');
  await drawTteFooter(doc, spj, qr, 'Kuitansi');
}

async function renderFakturBelanjaPage(doc: jsPDF, spj: SpjDocumentPackage) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX;
  const topY = PDF_MARGIN_MM;
  const nomorFaktur = resolveNomorFaktur(spj);
  const tanggalFaktur = spj.tanggalFaktur || spj.tanggalBast;

  // Header Penyedia (kiri) & Identitas Faktur (kanan)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('PENYEDIA BARANG / JASA', leftX, topY + 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  const vendorLines = doc.splitTextToSize(spj.penerima.toUpperCase(), 82) as string[];
  doc.text(vendorLines, leftX, topY + 7);
  const vendorEndY = topY + 7 + (vendorLines.length - 1) * 4.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const addrLines = doc.splitTextToSize(spj.alamatPenerima || '-', 82) as string[];
  doc.text(addrLines, leftX, vendorEndY + 4.5);
  const addrEndY = vendorEndY + 4.5 + (addrLines.length - 1) * 3.8;
  doc.text(
    `NPWP: ${spj.npwpPenerima && spj.npwpPenerima !== '-' ? spj.npwpPenerima : 'Non-NPWP'}`,
    leftX,
    addrEndY + 4.2
  );

  // Kanan: Judul FAKTUR BELANJA & metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('FAKTUR BELANJA', rightX, topY + 4, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`No. Faktur : ${nomorFaktur}`, rightX, topY + 9.5, { align: 'right' });
  doc.text(`Tanggal : ${formatTanggalIndonesia(tanggalFaktur)}`, rightX, topY + 13.8, {
    align: 'right',
  });
  doc.text(`Ref. Nota Pesanan : ${spj.nomorNotaPesanan}`, rightX, topY + 18.1, {
    align: 'right',
  });
  doc.text(`No. Bukti BKU : ${spj.noBuktiBku}`, rightX, topY + 22.4, { align: 'right' });

  let y = Math.max(addrEndY + 8, topY + 25.5);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.8);
  doc.line(leftX, y, rightX, y);

  // Kotak Kepada Yth & Keperluan Transaksi
  y += 5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);

  const uraianLines = doc.splitTextToSize(spj.uraianKegiatan, contentWidth / 2 - 6) as string[];
  const schoolAddr = [spj.sekolah.alamat, spj.sekolah.kabupaten].filter(Boolean).join(', ');
  const schoolAddrLines = doc.splitTextToSize(schoolAddr, contentWidth / 2 - 6) as string[];
  const infoBoxH = Math.max(22, 12 + Math.max(uraianLines.length, schoolAddrLines.length) * 4);
  doc.rect(leftX, y, contentWidth, infoBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('KEPADA YTH.', leftX + 3, y + 4.5);
  doc.text('KEPERLUAN / URAIAN TRANSAKSI', leftX + contentWidth / 2 + 2, y + 4.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`Bendahara BOSP ${spj.sekolah.namaSekolah}`, leftX + 3, y + 9, {
    maxWidth: contentWidth / 2 - 6,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(schoolAddrLines, leftX + 3, y + 13);
  doc.text(`NPSN: ${spj.sekolah.npsn}  |  TA ${spj.sekolah.tahunAnggaran}`, leftX + 3, y + infoBoxH - 3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text(uraianLines, leftX + contentWidth / 2 + 2, y + 9);
  doc.setFontSize(7.3);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Keg: ${spj.kodeKegiatan}  |  Rek: ${spj.kodeRekening}`,
    leftX + contentWidth / 2 + 2,
    y + infoBoxH - 3
  );

  y += infoBoxH + 6;
  y = drawItemsTable(doc, spj, y);

  // Ringkasan Total, Pajak & Terbilang
  const summaryW = 68;
  const summaryX = rightX - summaryW;
  const taxLines: Array<[string, number]> = [];
  if (spj.ppn > 0) taxLines.push(['PPN (11%)', spj.ppn]);
  if (spj.pph22 > 0) taxLines.push(['PPh Pasal 22', spj.pph22]);
  if (spj.pph23 > 0) taxLines.push(['PPh Pasal 23', spj.pph23]);
  if (spj.pph21 > 0) taxLines.push(['PPh Pasal 21', spj.pph21]);

  const summaryH = 15 + taxLines.length * 4.5;
  if (y + summaryH + 38 > pageHeight - PDF_MARGIN_MM - 20) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  // Kiri: Terbilang
  const leftNoteMaxW = contentWidth - summaryW - 6;
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`Terbilang: ${spj.terbilang}`, leftX, y + 4, { maxWidth: leftNoteMaxW });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Barang/jasa sebagaimana tercantum pada faktur ini telah diserahkan sesuai pesanan.',
    leftX,
    y + 13,
    { maxWidth: leftNoteMaxW }
  );

  // Kanan: Kotak Total
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(summaryX, y, summaryW, summaryH, 'FD');

  let sy = y + 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text('Subtotal / Bruto', summaryX + 3, sy);
  doc.text(formatRupiah(spj.jumlahBruto), rightX - 3, sy, { align: 'right' });

  for (const [label, val] of taxLines) {
    sy += 4.5;
    doc.text(label, summaryX + 3, sy);
    doc.text(formatRupiah(val), rightX - 3, sy, { align: 'right' });
  }

  sy += 3;
  doc.setDrawColor(148, 163, 184);
  doc.line(summaryX + 2, sy, rightX - 2, sy);
  sy += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  const hasNettoDiff = spj.jumlahNetto !== spj.jumlahBruto;
  doc.text(hasNettoDiff ? 'Total Dibayar (Netto)' : 'Total Tagihan Faktur', summaryX + 3, sy);
  doc.text(formatRupiah(hasNettoDiff ? spj.jumlahNetto : spj.jumlahBruto), rightX - 3, sy, {
    align: 'right',
  });

  y += Math.max(summaryH, 18) + 12;
  if (y + 34 > pageHeight - PDF_MARGIN_MM - 20) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  await drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Penerima / Bendahara BOSP,',
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara,
    spj.signatures.bendahara
  );
  await drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    'Hormat Kami / Penyedia,',
    spj.penerima,
    '-',
    spj.signatures.penyedia
  );

  const qr = await generateVerificationQr(spj, 'FAKTUR_BELANJA');
  await drawTteFooter(doc, spj, qr, 'Faktur Belanja');
}

async function renderFakturHonorariumPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = await drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX; // 159.2 mm
  const maxContentBottomY = pageHeight - PDF_MARGIN_MM - 22;
  const nomorDoc = resolveNomorFaktur(spj);
  const tanggalDoc = spj.tanggalLunasBayar || spj.tanggalFaktur || spj.tanggalKuitansi;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('DAFTAR PENERIMAAN HONORARIUM', pageWidth / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Nomor: ${nomorDoc}  |  No. Bukti BKU: ${spj.noBuktiBku}`, pageWidth / 2, y + 4.8, {
    align: 'center',
  });

  y += 11;
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const uraianLines = doc.splitTextToSize(spj.uraianKegiatan, contentWidth - 36) as string[];
  doc.text('Kegiatan / Uraian', leftX, y);
  doc.text(':', leftX + 30, y);
  doc.setFont('helvetica', 'bold');
  doc.text(uraianLines, leftX + 34, y);
  y += uraianLines.length * 4 + 1.5;

  doc.setFont('helvetica', 'normal');
  doc.text('Kode Keg. / Rek.', leftX, y);
  doc.text(':', leftX + 30, y);
  doc.text(
    `${spj.kodeKegiatan}  /  ${spj.kodeRekening}  (TA ${spj.sekolah.tahunAnggaran})`,
    leftX + 34,
    y
  );
  y += 4.5;

  doc.text('Tanggal Bayar', leftX, y);
  doc.text(':', leftX + 30, y);
  doc.text(formatTanggalIndonesia(tanggalDoc), leftX + 34, y);
  y += 6.5;

  const cols = [
    { label: 'No', x: leftX, w: 6, align: 'center' as const },
    { label: 'Nama Penerima', x: leftX + 6, w: 29, align: 'left' as const },
    { label: 'Jabatan / Tugas', x: leftX + 35, w: 21, align: 'left' as const },
    { label: 'Vol', x: leftX + 56, w: 14, align: 'center' as const },
    { label: 'Besaran', x: leftX + 70, w: 17, align: 'right' as const },
    { label: 'Bruto', x: leftX + 87, w: 18, align: 'right' as const },
    { label: 'PPh 21', x: leftX + 105, w: 15, align: 'right' as const },
    { label: 'Netto', x: leftX + 120, w: 18.2, align: 'right' as const },
    { label: 'Tanda Tangan', x: leftX + 138.2, w: 21, align: 'center' as const },
  ];

  const drawHeader = (headerY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(leftX, headerY, contentWidth, 8.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    for (const c of cols) {
      const tx =
        c.align === 'center'
          ? c.x + c.w / 2
          : c.align === 'right'
            ? c.x + c.w - 1.5
            : c.x + 1.5;
      doc.text(c.label, tx, headerY + 5.5, { align: c.align });
    }
    return headerY + 8.5;
  };

  y = drawHeader(y);
  doc.setFontSize(7.1);

  let sumItemBruto = 0;
  let sumItemPph21 = 0;

  spj.items.forEach((item, idx) => {
    const namaLines = doc.splitTextToSize(
      item.namaBarang || spj.penerima,
      cols[1].w - 3
    ) as string[];
    const jabatanText = item.jabatanPeran?.trim()
      ? item.spesifikasi && item.spesifikasi !== '-'
        ? `${item.jabatanPeran} (${item.spesifikasi})`
        : item.jabatanPeran
      : item.spesifikasi && item.spesifikasi !== '-'
        ? item.spesifikasi
        : '-';
    const jabLines = doc.splitTextToSize(jabatanText, cols[2].w - 3) as string[];
    const volLines = doc.splitTextToSize(`${item.volume} ${item.satuan}`, cols[3].w - 2) as string[];
    const rowLines = Math.max(namaLines.length, jabLines.length, volLines.length, 1);
    const rowHeight = Math.max(10, rowLines * 3.8 + 3.4);

    if (y + rowHeight > maxContentBottomY) {
      doc.addPage('a4', 'portrait');
      y = drawHeader(PDF_MARGIN_MM);
      doc.setFontSize(7.1);
    }

    const rowBruto = Math.max(0, Math.round(item.jumlah || 0));
    const rowPph21 = Math.max(0, Math.round(Number(item.pajakPph21) || 0));
    const rowNetto = Math.max(0, rowBruto - rowPph21);
    sumItemBruto += rowBruto;
    sumItemPph21 += rowPph21;

    doc.setDrawColor(203, 213, 225);
    doc.rect(leftX, y, contentWidth, rowHeight);
    let cx = leftX;
    for (let i = 0; i < cols.length - 1; i++) {
      cx += cols[i].w;
      doc.line(cx, y, cx, y + rowHeight);
    }

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), cols[0].x + cols[0].w / 2, y + 5.2, { align: 'center' });
    doc.text(namaLines, cols[1].x + 1.5, y + 4.8);
    doc.setTextColor(71, 85, 105);
    doc.text(jabLines, cols[2].x + 1.5, y + 4.8);
    doc.setTextColor(15, 23, 42);
    doc.text(volLines, cols[3].x + cols[3].w / 2, y + 4.8, { align: 'center' });
    doc.text(formatRupiah(item.hargaSatuan), cols[4].x + cols[4].w - 1.5, y + 5.2, {
      align: 'right',
    });
    doc.text(formatRupiah(rowBruto), cols[5].x + cols[5].w - 1.5, y + 5.2, { align: 'right' });
    doc.text(formatRupiah(rowPph21), cols[6].x + cols[6].w - 1.5, y + 5.2, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatRupiah(rowNetto), cols[7].x + cols[7].w - 1.5, y + 5.2, { align: 'right' });

    // Tanda tangan zig-zag (1. ..... kiri, 2. ..... kanan)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    const sigX = idx % 2 === 0 ? cols[8].x + 1.5 : cols[8].x + 9.5;
    doc.text(`${idx + 1}. ........`, sigX, y + rowHeight - 2.5);
    doc.setFontSize(7.1);

    y += rowHeight;
  });

  if (y + 10 > maxContentBottomY) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM;
  }

  const totalBruto = sumItemBruto > 0 ? sumItemBruto : spj.jumlahBruto;
  const totalPph21 = sumItemPph21 > 0 ? sumItemPph21 : spj.pph21;
  const totalNetto = Math.max(0, totalBruto - totalPph21);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.rect(leftX, y, contentWidth, 8.5, 'FD');
  let tcx = leftX;
  for (let i = 0; i < cols.length - 1; i++) {
    tcx += cols[i].w;
    if (i >= 4) doc.line(tcx, y, tcx, y + 8.5);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text('JUMLAH TOTAL', cols[4].x + cols[4].w - 1.5, y + 5.5, { align: 'right' });
  doc.text(formatRupiah(totalBruto), cols[5].x + cols[5].w - 1.5, y + 5.5, { align: 'right' });
  doc.text(formatRupiah(totalPph21), cols[6].x + cols[6].w - 1.5, y + 5.5, { align: 'right' });
  doc.text(formatRupiah(totalNetto), cols[7].x + cols[7].w - 1.5, y + 5.5, { align: 'right' });

  y += 12.5;
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8.2);
  doc.text(`Terbilang: ${terbilang(totalBruto)}`, leftX, y, { maxWidth: contentWidth });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Total Diterima Bersih (Netto): ${formatRupiah(totalNetto)} (Potongan PPh 21: ${formatRupiah(totalPph21)})`,
    leftX,
    y,
    { maxWidth: contentWidth }
  );

  y += 10;
  if (y + 34 > pageHeight - PDF_MARGIN_MM - 20) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  await drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Mengetahui / Setuju Bayar, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah,
    spj.signatures.kepalaSekolah
  );
  await drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP`,
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara,
    spj.signatures.bendahara
  );

  const qr = await generateVerificationQr(spj, 'DAFTAR_HONORARIUM');
  await drawTteFooter(doc, spj, qr, 'Daftar Penerimaan Honorarium');
}

async function renderFakturSppdPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = await drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX; // 159.2 mm
  const maxContentBottomY = pageHeight - PDF_MARGIN_MM - 22;
  const nomorDoc = resolveNomorFaktur(spj);
  const tanggalDoc = spj.tanggalLunasBayar || spj.tanggalFaktur || spj.tanggalKuitansi;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('DAFTAR PENERIMAAN BIAYA PERJALANAN DINAS (SPPD)', pageWidth / 2, y, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Nomor: ${nomorDoc}  |  No. Bukti BKU: ${spj.noBuktiBku}`, pageWidth / 2, y + 4.8, {
    align: 'center',
  });

  y += 11;
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const uraianLines = doc.splitTextToSize(spj.uraianKegiatan, contentWidth - 36) as string[];
  doc.text('Keperluan / Tugas', leftX, y);
  doc.text(':', leftX + 30, y);
  doc.setFont('helvetica', 'bold');
  doc.text(uraianLines, leftX + 34, y);
  y += uraianLines.length * 4 + 1.5;

  doc.setFont('helvetica', 'normal');
  doc.text('Kode Keg. / Rek.', leftX, y);
  doc.text(':', leftX + 30, y);
  doc.text(
    `${spj.kodeKegiatan}  /  ${spj.kodeRekening}  (TA ${spj.sekolah.tahunAnggaran})`,
    leftX + 34,
    y
  );
  y += 4.5;

  doc.text('Tanggal Bayar', leftX, y);
  doc.text(':', leftX + 30, y);
  doc.text(formatTanggalIndonesia(tanggalDoc), leftX + 34, y);
  y += 6.5;

  const cols = [
    { label: 'No', x: leftX, w: 7, align: 'center' as const },
    { label: 'Nama Pelaksana / NIP', x: leftX + 7, w: 34, align: 'left' as const },
    { label: 'Tujuan & Rincian Biaya', x: leftX + 41, w: 44, align: 'left' as const },
    { label: 'Lama / Vol', x: leftX + 85, w: 16, align: 'center' as const },
    { label: 'Tarif Satuan', x: leftX + 101, w: 19, align: 'right' as const },
    { label: 'Jumlah Diterima', x: leftX + 120, w: 20.2, align: 'right' as const },
    { label: 'Tanda Tangan', x: leftX + 140.2, w: 19, align: 'center' as const },
  ];

  const drawHeader = (headerY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(leftX, headerY, contentWidth, 8.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    for (const c of cols) {
      const tx =
        c.align === 'center'
          ? c.x + c.w / 2
          : c.align === 'right'
            ? c.x + c.w - 1.5
            : c.x + 1.5;
      doc.text(c.label, tx, headerY + 5.5, { align: c.align });
    }
    return headerY + 8.5;
  };

  y = drawHeader(y);
  doc.setFontSize(7.2);

  let sumSppd = 0;

  spj.items.forEach((item, idx) => {
    const pelaksanaText = item.nipGolongan?.trim()
      ? `${item.namaBarang || spj.penerima}\nNIP/Gol: ${item.nipGolongan}`
      : item.namaBarang || spj.penerima;
    const tujuanParts = [
      item.tujuanTanggal?.trim() || '',
      item.spesifikasi && item.spesifikasi !== '-' ? item.spesifikasi : '',
    ].filter(Boolean);
    const tujuanText = tujuanParts.length > 0 ? tujuanParts.join(' — ') : spj.uraianKegiatan;

    const pelaksanaLines = doc.splitTextToSize(pelaksanaText, cols[1].w - 3) as string[];
    const tujuanLines = doc.splitTextToSize(tujuanText, cols[2].w - 3) as string[];
    const volLines = doc.splitTextToSize(`${item.volume} ${item.satuan}`, cols[3].w - 2) as string[];
    const rowLines = Math.max(pelaksanaLines.length, tujuanLines.length, volLines.length, 1);
    const rowHeight = Math.max(10.5, rowLines * 3.8 + 3.4);

    if (y + rowHeight > maxContentBottomY) {
      doc.addPage('a4', 'portrait');
      y = drawHeader(PDF_MARGIN_MM);
      doc.setFontSize(7.2);
    }

    const rowAmount = Math.max(0, Math.round(item.jumlah || 0));
    sumSppd += rowAmount;

    doc.setDrawColor(203, 213, 225);
    doc.rect(leftX, y, contentWidth, rowHeight);
    let cx = leftX;
    for (let i = 0; i < cols.length - 1; i++) {
      cx += cols[i].w;
      doc.line(cx, y, cx, y + rowHeight);
    }

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), cols[0].x + cols[0].w / 2, y + 5.2, { align: 'center' });
    doc.text(pelaksanaLines, cols[1].x + 1.5, y + 4.8);
    doc.setTextColor(71, 85, 105);
    doc.text(tujuanLines, cols[2].x + 1.5, y + 4.8);
    doc.setTextColor(15, 23, 42);
    doc.text(volLines, cols[3].x + cols[3].w / 2, y + 4.8, { align: 'center' });
    doc.text(formatRupiah(item.hargaSatuan), cols[4].x + cols[4].w - 1.5, y + 5.2, {
      align: 'right',
    });
    doc.setFont('helvetica', 'bold');
    doc.text(formatRupiah(rowAmount), cols[5].x + cols[5].w - 1.5, y + 5.2, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    const sigX = idx % 2 === 0 ? cols[6].x + 1.5 : cols[6].x + 8.5;
    doc.text(`${idx + 1}. ......`, sigX, y + rowHeight - 2.5);
    doc.setFontSize(7.2);

    y += rowHeight;
  });

  if (y + 10 > maxContentBottomY) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM;
  }

  const totalSppd = sumSppd > 0 ? sumSppd : spj.jumlahBruto;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.rect(leftX, y, contentWidth, 8.5, 'FD');
  let tcx = leftX;
  for (let i = 0; i < cols.length - 1; i++) {
    tcx += cols[i].w;
    if (i >= 4) doc.line(tcx, y, tcx, y + 8.5);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAL BIAYA PERJALANAN DINAS (SPPD)', cols[4].x + cols[4].w - 1.5, y + 5.5, {
    align: 'right',
  });
  doc.text(formatRupiah(totalSppd), cols[5].x + cols[5].w - 1.5, y + 5.5, { align: 'right' });

  y += 12.5;
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8.2);
  doc.text(`Terbilang: ${terbilang(totalSppd)}`, leftX, y, { maxWidth: contentWidth });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Biaya perjalanan dinas telah dibayarkan sesuai bukti pengeluaran riil / surat tugas (bebas potongan pajak).',
    leftX,
    y,
    { maxWidth: contentWidth }
  );

  y += 10;
  if (y + 34 > pageHeight - PDF_MARGIN_MM - 20) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  await drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Mengetahui / KPA, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah,
    spj.signatures.kepalaSekolah
  );
  await drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP`,
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara,
    spj.signatures.bendahara
  );

  const qr = await generateVerificationQr(spj, 'DAFTAR_SPPD');
  await drawTteFooter(doc, spj, qr, 'Daftar Penerimaan SPPD');
}

async function renderFakturPage(
  doc: jsPDF,
  spj: SpjDocumentPackage,
  formatOverride?: FakturFormat
) {
  const fmt = formatOverride || resolveFakturFormat(spj);
  if (fmt === 'honorarium') {
    await renderFakturHonorariumPage(doc, spj);
    return;
  }
  if (fmt === 'sppd') {
    await renderFakturSppdPage(doc, spj);
    return;
  }
  await renderFakturBelanjaPage(doc, spj);
}

export async function buildSpjPdf(
  spj: SpjDocumentPackage,
  kind: SpjDocType,
  options?: { fakturFormat?: FakturFormat }
): Promise<{ doc: jsPDF; base64: string; fileName: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const fmt = options?.fakturFormat || resolveFakturFormat(spj);

  if (kind === 'nota_pesanan') {
    await renderNotaPesananPage(doc, spj);
  } else if (kind === 'faktur') {
    await renderFakturPage(doc, spj, fmt);
  } else if (kind === 'bast') {
    await renderBastPage(doc, spj);
  } else if (kind === 'kuitansi') {
    await renderKuitansiPage(doc, spj);
  } else {
    await renderNotaPesananPage(doc, spj);
    doc.addPage('a4', 'portrait');
    await renderFakturPage(doc, spj, fmt);
    doc.addPage('a4', 'portrait');
    await renderBastPage(doc, spj);
    doc.addPage('a4', 'portrait');
    await renderKuitansiPage(doc, spj);
  }

  const safeCode = spj.noBuktiBku.replace(/[^a-zA-Z0-9_-]/g, '-');
  const fakturFilePrefix =
    fmt === 'honorarium'
      ? 'DAFTAR-HONORARIUM'
      : fmt === 'sppd'
        ? 'DAFTAR-SPPD'
        : 'FAKTUR';
  const fileName =
    kind === 'paket_lengkap'
      ? `SPJ-Lengkap-${safeCode}.pdf`
      : kind === 'faktur'
        ? `${fakturFilePrefix}-${safeCode}.pdf`
        : `${kind.toUpperCase()}-${safeCode}.pdf`;
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';

  return { doc, base64, fileName };
}

export function generateSampleBkuPdf(): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('BUKU KAS UMUM (BKU) DANA BOS REGULER - TAHAP 1 2026', leftX, PDF_MARGIN_MM + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('UPT SD NEGERI 029 BENTENNA (NPSN: 40307113) - Format ARKAS', leftX, PDF_MARGIN_MM + 10);
  doc.line(leftX, PDF_MARGIN_MM + 13, rightX, PDF_MARGIN_MM + 13);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.2);
  const rows = [
    '15-03-2026 | BKU-005 | 03.03.01 | 5.1.02.01.0001 | Belanja Spidol & Penghapus Kelas | Toko ATK Cerdas | Rp 1.450.000',
    '18-03-2026 | BKU-006 | 06.07.01 | 5.1.02.02.0005 | Langganan Internet Fiber Maret | PT Telkom Edukasi | Rp 1.250.000',
    '22-03-2026 | BKU-007 | 05.05.01 | 5.2.05.01.0001 | Pengadaan Rak Buku Perpustakaan | CV Karya Furnitur | Rp 3.885.000',
  ];
  let y = PDF_MARGIN_MM + 22;
  for (const r of rows) {
    doc.text(r, leftX, y, { maxWidth: contentWidth });
    y += 10;
  }
  doc.save('Contoh-BKU-ARKAS-2026.pdf');
}

export function generateSampleRapbsPdf(): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('RAPBS / RKAS DANA BOS REGULER TAHUN ANGGARAN 2026', leftX, PDF_MARGIN_MM + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('UPT SD NEGERI 029 BENTENNA (NPSN: 40307113)', leftX, PDF_MARGIN_MM + 10);
  doc.line(leftX, PDF_MARGIN_MM + 13, rightX, PDF_MARGIN_MM + 13);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.2);
  const rows = [
    '07.12.01 | 5.1.02.04.0001 | Ekstrakurikuler Pramuka & Seni | Pengadaan Perlengkapan Lomba Siswa | Rp 6.500.000',
    '04.06.01 | 5.1.02.01.0012 | Kebersihan & UKS Sekolah | Belanja Alat Kesehatan UKS & Disinfektan | Rp 4.200.000',
  ];
  let y = PDF_MARGIN_MM + 22;
  for (const r of rows) {
    doc.text(r, leftX, y, { maxWidth: contentWidth });
    y += 10;
  }
  doc.save('Contoh-RAPBS-2026.pdf');
}

