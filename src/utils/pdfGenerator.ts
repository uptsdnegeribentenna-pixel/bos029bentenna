import { jsPDF } from 'jspdf';
import type { FakturFormat, SpjDocumentPackage } from '../types/bos';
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

export type SpjDocType =
  | 'nota_pesanan'
  | 'faktur'
  | 'bast'
  | 'kuitansi'
  | 'kuitansi_faktur'
  | 'paket_lengkap';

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
  startY: number,
  variant: 'default' | 'nota_pesanan' = 'default'
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const contentWidth = pageWidth - PDF_MARGIN_MM * 2; // 159.2 mm pada A4
  const maxContentBottomY = pageHeight - PDF_MARGIN_MM - 22;

  const isNotaPesanan = variant === 'nota_pesanan';
  const cols = isNotaPesanan
    ? [
        { label: 'No', x: leftX, w: 8, align: 'center' as const },
        { label: 'Nama Barang/Jasa', x: leftX + 8, w: 72.2, align: 'left' as const },
        { label: 'Spesifikasi', x: leftX + 80.2, w: 49, align: 'left' as const },
        { label: 'Jumlah', x: leftX + 129.2, w: 30, align: 'center' as const },
      ]
    : [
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
    const qtyLines = doc.splitTextToSize(`${item.volume} ${item.satuan}`, cols[3].w - 2) as string[];
    const rowLines = Math.max(nameLines.length, specLines.length, qtyLines.length, 1);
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
    doc.text(qtyLines, cols[3].x + cols[3].w / 2, y + 4.8, { align: 'center' });
    if (!isNotaPesanan) {
      doc.text(formatRupiah(item.hargaSatuan), cols[4].x + cols[4].w - 2, y + 5, { align: 'right' });
      doc.text(formatRupiah(item.jumlah), cols[5].x + cols[5].w - 2, y + 5, { align: 'right' });
    }

    y += rowHeight;
  });

  if (isNotaPesanan) {
    return y + 7;
  }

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

function drawSignatureBlock(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  title: string,
  name: string,
  nip: string
) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + width / 2, y, { align: 'center' });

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
  y = drawItemsTable(doc, spj, y, 'nota_pesanan');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.text(
    'Pembayaran dilakukan secara non-tunai/tunai setelah barang/jasa diterima dalam kondisi baik dan lengkap sesuai BAST.',
    leftX,
    y,
    { maxWidth: contentWidth }
  );

  y += 12;
  if (y + 34 > pageHeight - PDF_MARGIN_MM) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Pemesan / Kepala Sekolah,',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah
  );
  drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    'Bendahara Dana BOS,',
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara
  );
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
  if (y + 34 > pageHeight - PDF_MARGIN_MM) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  const colW = 51;
  const colGap = (contentWidth - colW * 3) / 2;
  drawSignatureBlock(
    doc,
    leftX,
    y,
    colW,
    'PIHAK PERTAMA (Penyedia),',
    spj.penerima,
    '-'
  );
  drawSignatureBlock(
    doc,
    leftX + colW + colGap,
    y,
    colW,
    'PIHAK KEDUA (Penerima),',
    spj.sekolah.namaPengurusBarang,
    spj.sekolah.nipPengurusBarang
  );
  drawSignatureBlock(
    doc,
    rightX - colW,
    y,
    colW,
    'Mengetahui, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah
  );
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

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  const kepadaNameLines = doc.splitTextToSize(
    `Bendahara BOSP ${spj.sekolah.namaSekolah}`,
    contentWidth / 2 - 6
  ) as string[];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const schoolAddr = [spj.sekolah.alamat, spj.sekolah.kabupaten].filter(Boolean).join(', ');
  const schoolAddrLines = doc.splitTextToSize(schoolAddr, contentWidth / 2 - 6) as string[];
  doc.setFontSize(7.8);
  const uraianLines = doc.splitTextToSize(spj.uraianKegiatan, contentWidth / 2 - 6) as string[];

  const addrStartOffset = 9 + kepadaNameLines.length * 3.8;
  const leftBlockH = addrStartOffset + schoolAddrLines.length * 3.5 + 6.5;
  const rightBlockH = 9 + uraianLines.length * 3.7 + 6.5;
  const infoBoxH = Math.max(22, leftBlockH, rightBlockH);
  doc.rect(leftX, y, contentWidth, infoBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('KEPADA YTH.', leftX + 3, y + 4.5);
  doc.text('KEPERLUAN / URAIAN TRANSAKSI', leftX + contentWidth / 2 + 2, y + 4.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(kepadaNameLines, leftX + 3, y + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(schoolAddrLines, leftX + 3, y + addrStartOffset);
  doc.text(`NPSN: ${spj.sekolah.npsn}  |  TA ${spj.sekolah.tahunAnggaran}`, leftX + 3, y + infoBoxH - 2.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text(uraianLines, leftX + contentWidth / 2 + 2, y + 9);
  doc.setFontSize(7.3);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Keg: ${spj.kodeKegiatan}  |  Rek: ${spj.kodeRekening}`,
    leftX + contentWidth / 2 + 2,
    y + infoBoxH - 2.6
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
  if ((spj.ppd || 0) > 0) taxLines.push(['PPD (Pajak Daerah)', spj.ppd || 0]);
  if (taxLines.length > 1) {
    const totalPajakPdf =
      spj.ppn + spj.pph21 + spj.pph22 + spj.pph23 + (spj.ppd || 0);
    taxLines.push(['Total Potongan Pajak', totalPajakPdf]);
  }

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
  if (y + 34 > pageHeight - PDF_MARGIN_MM) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Penerima / Bendahara BOSP,',
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara
  );
  drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    'Hormat Kami / Penyedia,',
    spj.penerima,
    '-'
  );
}

async function renderFakturHonorariumPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = await drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX; // 159.2 mm
  const maxContentBottomY = pageHeight - PDF_MARGIN_MM - 4;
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
  if (y + 34 > pageHeight - PDF_MARGIN_MM) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Mengetahui / Setuju Bayar, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah
  );
  drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP`,
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara
  );
}

async function renderFakturSppdPage(doc: jsPDF, spj: SpjDocumentPackage) {
  let y = await drawKopSurat(doc, spj);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX; // 159.2 mm
  const maxContentBottomY = pageHeight - PDF_MARGIN_MM - 4;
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
  if (y + 34 > pageHeight - PDF_MARGIN_MM) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  drawSignatureBlock(
    doc,
    leftX,
    y,
    68,
    'Mengetahui / KPA, Kepala Sekolah',
    spj.sekolah.namaKepalaSekolah,
    spj.sekolah.nipKepalaSekolah
  );
  drawSignatureBlock(
    doc,
    rightX - 68,
    y,
    68,
    `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP`,
    spj.sekolah.namaBendahara,
    spj.sekolah.nipBendahara
  );
}

async function drawKopSuratCompact(
  doc: jsPDF,
  spj: SpjDocumentPackage,
  topY = 18
): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const s = spj.sekolah;
  const [kopLine1, kopLine2] = splitKopDinasLines(s);

  const logoSize = 14;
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
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(kopLine1, pageWidth / 2, topY + 2.4, { align: 'center' });
  doc.text(kopLine2, pageWidth / 2, topY + 6.0, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.text(s.namaSekolah.toUpperCase(), pageWidth / 2, topY + 10.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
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
    doc.text(`Alamat : ${addrLine1}`, pageWidth / 2, topY + 13.6, { align: 'center' });
  }
  if (addrLine2) {
    doc.text(addrLine2, pageWidth / 2, topY + 16.6, { align: 'center' });
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.75);
  doc.line(leftX, topY + 18.8, rightX, topY + 18.8);
  doc.setLineWidth(0.25);
  doc.line(leftX, topY + 19.6, rightX, topY + 19.6);

  return topY + 22.8;
}

function drawSignatureBlockCompact(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  title: string,
  name: string,
  nip: string
) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + width / 2, y, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(name, x + width / 2, y + 21.5, { align: 'center', maxWidth: width - 2 });
  doc.setLineWidth(0.25);
  doc.line(x + 4, y + 22.5, x + width - 4, y + 22.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(nip && nip !== '-' ? `NIP. ${nip}` : 'Rekanan / Penyedia', x + width / 2, y + 26.2, {
    align: 'center',
  });
}

async function renderKuitansiFakturSinglePage(
  doc: jsPDF,
  spj: SpjDocumentPackage,
  fmt: FakturFormat
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const leftX = PDF_MARGIN_MM;
  const rightX = pageWidth - PDF_MARGIN_MM;
  const contentWidth = rightX - leftX; // 159.2 mm
  const maxBottomY = pageHeight - 15; // 282 mm agar muat tanda tangan penuh 1 lembar
  const s = spj.sekolah;

  // =========================================================
  // BAGIAN ATAS: KUITANSI (dengan Kop Surat ringkas)
  // =========================================================
  let y = await drawKopSuratCompact(doc, spj, 18);

  // Garis tipis pemisah di atas judul KUITANSI
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.3);
  doc.line(leftX, y - 0.8, rightX, y - 0.8);

  y += 3.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('K U I T A N S I', pageWidth / 2, y, { align: 'center' });

  y += 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const metaRows: Array<[string, string]> = [
    ['Nomor', extractKuitansiShortNumber(spj.nomorKuitansi, spj.noBuktiBku)],
    ['Tahun Anggaran', s.tahunAnggaran],
    ['Nomor Bukti', spj.noBuktiBku],
    ['Kode Rekening', spj.kodeRekening],
  ];
  for (const [label, val] of metaRows) {
    doc.text(label, leftX, y);
    doc.text(':', leftX + 27, y);
    doc.text(val, leftX + 30.5, y);
    y += 4.0;
  }
  drawDashedLine(doc, leftX, y - 1, leftX + 68);

  y += 5;
  doc.setFontSize(8.1);
  const colonX = leftX + 31;
  const valX = leftX + 34.5;
  const valMaxW = rightX - valX - 1;

  doc.text('Telah terima dari', leftX, y);
  doc.text(':', colonX, y);
  doc.text(`Bendahara BOS ${s.namaSekolah}`, valX, y, { maxWidth: valMaxW });
  drawDashedLine(doc, valX, y + 1.5, rightX);

  y += 5.8;
  doc.text('Uang sejumlah', leftX, y);
  doc.text(':', colonX, y);
  doc.setFont('helvetica', 'bolditalic');
  const terbilangLines = doc.splitTextToSize(spj.terbilang, valMaxW) as string[];
  doc.text(terbilangLines, valX, y);
  const terbilangEndY = y + (terbilangLines.length - 1) * 3.8 + 1.5;
  drawDashedLine(doc, valX, terbilangEndY, rightX);

  y = terbilangEndY + 4.8;
  doc.setFont('helvetica', 'normal');
  doc.text('Untuk Pembayaran', leftX, y);
  doc.text(':', colonX, y);
  const uraianLines = doc.splitTextToSize(spj.uraianKegiatan, valMaxW) as string[];
  doc.text(uraianLines, valX, y);
  const uraianEndY = y + (uraianLines.length - 1) * 3.8 + 1.5;
  drawDashedLine(doc, valX, uraianEndY, rightX);

  // Kotak Terbilang Rp
  y = uraianEndY + 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.text('Terbilang', leftX, y + 4.8);
  doc.text(':', leftX + 17, y + 4.8);

  const boxX = leftX + 21;
  const boxW = 42;
  const boxH = 7.4;
  const skew = 2.0;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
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
  doc.setFontSize(9.8);
  doc.text(formatRupiahDot(spj.jumlahBruto), boxX + boxW / 2 + skew / 2, y + 5.0, {
    align: 'center',
  });

  // Tanda tangan Kuitansi (3 kolom)
  y += boxH + 5.5;
  const col1X = leftX;
  const col2X = leftX + 54;
  const col3X = leftX + 109;
  const kotaTtd = (s.kecamatan || s.kabupaten || '')
    .replace(/^(Kecamatan|Kec\.)\s+/i, '')
    .replace(/^Kab\.\s*/i, '');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.text(`${kotaTtd}, ${formatTanggalSlash(spj.tanggalKuitansi)}`, col3X, y);

  y += 4.2;
  doc.text('Setuju bayar', col1X, y);
  doc.text(/UPT/i.test(s.namaSekolah) ? 'Kepala UPT,' : 'Kepala Sekolah,', col1X, y + 3.5);

  doc.text(
    `Lunas Bayar : ${formatTanggalSlash(spj.tanggalLunasBayar || spj.tanggalKuitansi)}`,
    col2X,
    y
  );
  doc.text('Bendahara BOSP,', col2X, y + 3.5);
  doc.text('Yang Menerima,', col3X, y + 3.5);

  const kuitansiNameY = y + 15.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.7);
  doc.text(s.namaKepalaSekolah, col1X, kuitansiNameY, { maxWidth: 48 });
  doc.setLineWidth(0.3);
  doc.line(
    col1X,
    kuitansiNameY + 0.9,
    col1X + Math.min(48, Math.max(32, doc.getTextWidth(s.namaKepalaSekolah))),
    kuitansiNameY + 0.9
  );

  doc.text(s.namaBendahara, col2X, kuitansiNameY, { maxWidth: 48 });
  doc.line(
    col2X,
    kuitansiNameY + 0.9,
    col2X + Math.min(48, Math.max(32, doc.getTextWidth(s.namaBendahara))),
    kuitansiNameY + 0.9
  );

  doc.text(spj.penerima, col3X, kuitansiNameY, { maxWidth: rightX - col3X });
  drawDashedLine(doc, col3X, kuitansiNameY + 1.1, rightX);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.text(`NIP. ${s.nipKepalaSekolah}`, col1X, kuitansiNameY + 4.0);
  doc.text(`NIP. ${s.nipBendahara}`, col2X, kuitansiNameY + 4.0);

  // =========================================================
  // GARIS PEMISAH ANTARA KUITANSI (ATAS) & FAKTUR (BAWAH)
  // =========================================================
  const dividerY = kuitansiNameY + 7.2;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(leftX, dividerY, rightX, dividerY);

  y = dividerY + 4.5;

  // =========================================================
  // BAGIAN BAWAH: FAKTUR (di lembar yang sama)
  // =========================================================
  const nomorFaktur = resolveNomorFaktur(spj);

  if (fmt === 'honorarium') {
    const tanggalDoc = spj.tanggalLunasBayar || spj.tanggalFaktur || spj.tanggalKuitansi;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('DAFTAR PENERIMAAN HONORARIUM', pageWidth / 2, y, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(`Nomor: ${nomorFaktur}  |  No. Bukti BKU: ${spj.noBuktiBku}`, pageWidth / 2, y + 3.8, {
      align: 'center',
    });

    y += 7.5;
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    const hUraian = doc.splitTextToSize(spj.uraianKegiatan, contentWidth - 28) as string[];
    doc.text('Kegiatan / Uraian :', leftX, y);
    doc.setFont('helvetica', 'bold');
    doc.text(hUraian, leftX + 26, y);
    y += hUraian.length * 3.3 + 0.8;
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Kode: ${spj.kodeKegiatan} / ${spj.kodeRekening} (TA ${s.tahunAnggaran})   |   Tgl Bayar: ${formatTanggalIndonesia(tanggalDoc)}`,
      leftX,
      y
    );
    y += 4;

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

    const drawHonHeader = (hy: number) => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(148, 163, 184);
      doc.rect(leftX, hy, contentWidth, 6.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      for (const c of cols) {
        const tx =
          c.align === 'center'
            ? c.x + c.w / 2
            : c.align === 'right'
              ? c.x + c.w - 1.2
              : c.x + 1.2;
        doc.text(c.label, tx, hy + 4.2, { align: c.align });
      }
      return hy + 6.2;
    };

    y = drawHonHeader(y);
    doc.setFontSize(6.6);
    let sumBruto = 0;
    let sumPph21 = 0;

    spj.items.forEach((item, idx) => {
      const namaLines = doc.splitTextToSize(item.namaBarang || spj.penerima, cols[1].w - 2.5) as string[];
      const jabText = item.jabatanPeran?.trim() || (item.spesifikasi && item.spesifikasi !== '-' ? item.spesifikasi : '-');
      const jabLines = doc.splitTextToSize(jabText, cols[2].w - 2.5) as string[];
      const volLines = doc.splitTextToSize(`${item.volume} ${item.satuan}`, cols[3].w - 2) as string[];
      const rowLines = Math.max(namaLines.length, jabLines.length, volLines.length, 1);
      const rowH = Math.max(6.8, rowLines * 3.1 + 2.4);

      if (y + rowH > maxBottomY - 6) {
        doc.addPage('a4', 'portrait');
        y = drawHonHeader(PDF_MARGIN_MM);
        doc.setFontSize(6.6);
      }

      const rBruto = Math.max(0, Math.round(item.jumlah || 0));
      const rPph21 = Math.max(0, Math.round(Number(item.pajakPph21) || 0));
      const rNetto = Math.max(0, rBruto - rPph21);
      sumBruto += rBruto;
      sumPph21 += rPph21;

      doc.setDrawColor(203, 213, 225);
      doc.rect(leftX, y, contentWidth, rowH);
      let cx = leftX;
      for (let i = 0; i < cols.length - 1; i++) {
        cx += cols[i].w;
        doc.line(cx, y, cx, y + rowH);
      }

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(String(idx + 1), cols[0].x + cols[0].w / 2, y + 4.1, { align: 'center' });
      doc.text(namaLines, cols[1].x + 1.2, y + 3.8);
      doc.setTextColor(71, 85, 105);
      doc.text(jabLines, cols[2].x + 1.2, y + 3.8);
      doc.setTextColor(15, 23, 42);
      doc.text(volLines, cols[3].x + cols[3].w / 2, y + 3.8, { align: 'center' });
      doc.text(formatRupiah(item.hargaSatuan), cols[4].x + cols[4].w - 1.2, y + 4.1, { align: 'right' });
      doc.text(formatRupiah(rBruto), cols[5].x + cols[5].w - 1.2, y + 4.1, { align: 'right' });
      doc.text(formatRupiah(rPph21), cols[6].x + cols[6].w - 1.2, y + 4.1, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatRupiah(rNetto), cols[7].x + cols[7].w - 1.2, y + 4.1, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      const sigX = idx % 2 === 0 ? cols[8].x + 1.2 : cols[8].x + 9.2;
      doc.text(`${idx + 1}. .....`, sigX, y + rowH - 1.8);
      doc.setFontSize(6.6);
      y += rowH;
    });

    const totalBruto = sumBruto > 0 ? sumBruto : spj.jumlahBruto;
    const totalPph21 = sumPph21 > 0 ? sumPph21 : spj.pph21;
    const totalNetto = Math.max(0, totalBruto - totalPph21);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(148, 163, 184);
    doc.rect(leftX, y, contentWidth, 6.2, 'FD');
    let tcx = leftX;
    for (let i = 0; i < cols.length - 1; i++) {
      tcx += cols[i].w;
      if (i >= 4) doc.line(tcx, y, tcx, y + 6.2);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.text('JUMLAH TOTAL', cols[4].x + cols[4].w - 1.2, y + 4.2, { align: 'right' });
    doc.text(formatRupiah(totalBruto), cols[5].x + cols[5].w - 1.2, y + 4.2, { align: 'right' });
    doc.text(formatRupiah(totalPph21), cols[6].x + cols[6].w - 1.2, y + 4.2, { align: 'right' });
    doc.text(formatRupiah(totalNetto), cols[7].x + cols[7].w - 1.2, y + 4.2, { align: 'right' });

    y += 9.5;
    doc.setFont('helvetica', 'bolditalic');
    doc.setFontSize(7.2);
    doc.text(
      `Terbilang: ${terbilang(totalBruto)} | Netto: ${formatRupiah(totalNetto)} (PPh 21: ${formatRupiah(totalPph21)})`,
      leftX,
      y,
      { maxWidth: contentWidth }
    );

    y += 7;
    if (y + 27 > maxBottomY) {
      doc.addPage('a4', 'portrait');
      y = PDF_MARGIN_MM + 4;
    }
    drawSignatureBlockCompact(
      doc,
      leftX,
      y,
      68,
      'Mengetahui / Setuju Bayar, Kepala Sekolah',
      s.namaKepalaSekolah,
      s.nipKepalaSekolah
    );
    drawSignatureBlockCompact(
      doc,
      rightX - 68,
      y,
      68,
      `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP`,
      s.namaBendahara,
      s.nipBendahara
    );
    return;
  }

  if (fmt === 'sppd') {
    const tanggalDoc = spj.tanggalLunasBayar || spj.tanggalFaktur || spj.tanggalKuitansi;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text('DAFTAR PENERIMAAN BIAYA PERJALANAN DINAS (SPPD)', pageWidth / 2, y, {
      align: 'center',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(`Nomor: ${nomorFaktur}  |  No. Bukti BKU: ${spj.noBuktiBku}`, pageWidth / 2, y + 3.8, {
      align: 'center',
    });

    y += 7.5;
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    const sUraian = doc.splitTextToSize(spj.uraianKegiatan, contentWidth - 28) as string[];
    doc.text('Keperluan / Tugas :', leftX, y);
    doc.setFont('helvetica', 'bold');
    doc.text(sUraian, leftX + 26, y);
    y += sUraian.length * 3.3 + 0.8;
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Kode: ${spj.kodeKegiatan} / ${spj.kodeRekening} (TA ${s.tahunAnggaran})   |   Tgl Bayar: ${formatTanggalIndonesia(tanggalDoc)}`,
      leftX,
      y
    );
    y += 4;

    const cols = [
      { label: 'No', x: leftX, w: 7, align: 'center' as const },
      { label: 'Nama Pelaksana / NIP', x: leftX + 7, w: 34, align: 'left' as const },
      { label: 'Tujuan & Rincian Biaya', x: leftX + 41, w: 44, align: 'left' as const },
      { label: 'Lama / Vol', x: leftX + 85, w: 16, align: 'center' as const },
      { label: 'Tarif Satuan', x: leftX + 101, w: 19, align: 'right' as const },
      { label: 'Jumlah Diterima', x: leftX + 120, w: 20.2, align: 'right' as const },
      { label: 'Tanda Tangan', x: leftX + 140.2, w: 19, align: 'center' as const },
    ];

    const drawSppdHeader = (hy: number) => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(148, 163, 184);
      doc.rect(leftX, hy, contentWidth, 6.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      for (const c of cols) {
        const tx =
          c.align === 'center'
            ? c.x + c.w / 2
            : c.align === 'right'
              ? c.x + c.w - 1.2
              : c.x + 1.2;
        doc.text(c.label, tx, hy + 4.2, { align: c.align });
      }
      return hy + 6.2;
    };

    y = drawSppdHeader(y);
    doc.setFontSize(6.6);
    let sumSppd = 0;

    spj.items.forEach((item, idx) => {
      const pelaksanaText = item.nipGolongan?.trim()
        ? `${item.namaBarang || spj.penerima} (${item.nipGolongan})`
        : item.namaBarang || spj.penerima;
      const tujuanParts = [
        item.tujuanTanggal?.trim() || '',
        item.spesifikasi && item.spesifikasi !== '-' ? item.spesifikasi : '',
      ].filter(Boolean);
      const tujuanText = tujuanParts.length > 0 ? tujuanParts.join(' — ') : spj.uraianKegiatan;

      const pelaksanaLines = doc.splitTextToSize(pelaksanaText, cols[1].w - 2.5) as string[];
      const tujuanLines = doc.splitTextToSize(tujuanText, cols[2].w - 2.5) as string[];
      const volLines = doc.splitTextToSize(`${item.volume} ${item.satuan}`, cols[3].w - 2) as string[];
      const rowLines = Math.max(pelaksanaLines.length, tujuanLines.length, volLines.length, 1);
      const rowH = Math.max(7, rowLines * 3.1 + 2.4);

      if (y + rowH > maxBottomY - 6) {
        doc.addPage('a4', 'portrait');
        y = drawSppdHeader(PDF_MARGIN_MM);
        doc.setFontSize(6.6);
      }

      const rowAmount = Math.max(0, Math.round(item.jumlah || 0));
      sumSppd += rowAmount;

      doc.setDrawColor(203, 213, 225);
      doc.rect(leftX, y, contentWidth, rowH);
      let cx = leftX;
      for (let i = 0; i < cols.length - 1; i++) {
        cx += cols[i].w;
        doc.line(cx, y, cx, y + rowH);
      }

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(String(idx + 1), cols[0].x + cols[0].w / 2, y + 4.1, { align: 'center' });
      doc.text(pelaksanaLines, cols[1].x + 1.2, y + 3.8);
      doc.setTextColor(71, 85, 105);
      doc.text(tujuanLines, cols[2].x + 1.2, y + 3.8);
      doc.setTextColor(15, 23, 42);
      doc.text(volLines, cols[3].x + cols[3].w / 2, y + 3.8, { align: 'center' });
      doc.text(formatRupiah(item.hargaSatuan), cols[4].x + cols[4].w - 1.2, y + 4.1, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatRupiah(rowAmount), cols[5].x + cols[5].w - 1.2, y + 4.1, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      const sigX = idx % 2 === 0 ? cols[6].x + 1.2 : cols[6].x + 8.2;
      doc.text(`${idx + 1}. .....`, sigX, y + rowH - 1.8);
      doc.setFontSize(6.6);
      y += rowH;
    });

    const totalSppd = sumSppd > 0 ? sumSppd : spj.jumlahBruto;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(148, 163, 184);
    doc.rect(leftX, y, contentWidth, 6.2, 'FD');
    let tcx = leftX;
    for (let i = 0; i < cols.length - 1; i++) {
      tcx += cols[i].w;
      if (i >= 4) doc.line(tcx, y, tcx, y + 6.2);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.7);
    doc.text('TOTAL BIAYA SPPD', cols[4].x + cols[4].w - 1.2, y + 4.2, { align: 'right' });
    doc.text(formatRupiah(totalSppd), cols[5].x + cols[5].w - 1.2, y + 4.2, { align: 'right' });

    y += 9.5;
    doc.setFont('helvetica', 'bolditalic');
    doc.setFontSize(7.2);
    doc.text(`Terbilang: ${terbilang(totalSppd)}`, leftX, y, { maxWidth: contentWidth });

    y += 7;
    if (y + 27 > maxBottomY) {
      doc.addPage('a4', 'portrait');
      y = PDF_MARGIN_MM + 4;
    }
    drawSignatureBlockCompact(
      doc,
      leftX,
      y,
      68,
      'Mengetahui / KPA, Kepala Sekolah',
      s.namaKepalaSekolah,
      s.nipKepalaSekolah
    );
    drawSignatureBlockCompact(
      doc,
      rightX - 68,
      y,
      68,
      `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP`,
      s.namaBendahara,
      s.nipBendahara
    );
    return;
  }

  // Format standar: Faktur Belanja (di bagian bawah lembar yang sama)
  const tanggalFaktur = spj.tanggalFaktur || spj.tanggalBast;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('PENYEDIA BARANG / JASA', leftX, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  const vendorLines = doc.splitTextToSize(spj.penerima.toUpperCase(), 80) as string[];
  doc.text(vendorLines, leftX, y + 4.5);
  const vendorEndY = y + 4.5 + (vendorLines.length - 1) * 4.0;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const addrLines = doc.splitTextToSize(spj.alamatPenerima || '-', 80) as string[];
  doc.text(addrLines, leftX, vendorEndY + 3.8);
  const addrEndY = vendorEndY + 3.8 + (addrLines.length - 1) * 3.4;
  doc.text(
    `NPWP: ${spj.npwpPenerima && spj.npwpPenerima !== '-' ? spj.npwpPenerima : 'Non-NPWP'}`,
    leftX,
    addrEndY + 3.6
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('FAKTUR BELANJA', rightX, y + 2.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text(`No. Faktur : ${nomorFaktur}`, rightX, y + 7.0, { align: 'right' });
  doc.text(`Tanggal : ${formatTanggalIndonesia(tanggalFaktur)}`, rightX, y + 10.5, {
    align: 'right',
  });
  doc.text(`Ref. Nota Pesanan : ${spj.nomorNotaPesanan}`, rightX, y + 14.0, {
    align: 'right',
  });
  doc.text(`No. Bukti BKU : ${spj.noBuktiBku}`, rightX, y + 17.5, {
    align: 'right',
  });

  y = Math.max(addrEndY + 6.5, y + 20.5);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(leftX, y, rightX, y);

  y += 3.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  const kepadaNameLines = doc.splitTextToSize(
    `Bendahara BOSP ${s.namaSekolah}`,
    contentWidth / 2 - 5
  ) as string[];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  const schoolAddr = [s.alamat, s.kabupaten].filter(Boolean).join(', ');
  const schoolAddrLines = doc.splitTextToSize(schoolAddr, contentWidth / 2 - 5) as string[];
  doc.setFontSize(7.1);
  const uraianFakturLines = doc.splitTextToSize(spj.uraianKegiatan, contentWidth / 2 - 5) as string[];

  const addrStartOffset = 7.4 + kepadaNameLines.length * 3.4;
  const leftBlockH = addrStartOffset + schoolAddrLines.length * 3.1 + 5.2;
  const rightBlockH = 7.4 + uraianFakturLines.length * 3.3 + 5.2;
  const infoBoxH = Math.max(18, leftBlockH, rightBlockH);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(leftX, y, contentWidth, infoBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('KEPADA YTH.', leftX + 2.5, y + 3.8);
  doc.text('KEPERLUAN / URAIAN TRANSAKSI', leftX + contentWidth / 2 + 2, y + 3.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  doc.text(kepadaNameLines, leftX + 2.5, y + 7.4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(schoolAddrLines, leftX + 2.5, y + addrStartOffset);
  doc.text(`NPSN: ${s.npsn}  |  TA ${s.tahunAnggaran}`, leftX + 2.5, y + infoBoxH - 2.2);

  doc.setFontSize(7.1);
  doc.setTextColor(15, 23, 42);
  doc.text(uraianFakturLines, leftX + contentWidth / 2 + 2, y + 7.4);
  doc.setFontSize(6.6);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Keg: ${spj.kodeKegiatan}  |  Rek: ${spj.kodeRekening}`,
    leftX + contentWidth / 2 + 2,
    y + infoBoxH - 2.2
  );

  y += infoBoxH + 3.5;

  // Tabel Item Faktur + Baris TOTAL NILAI TRANSAKSI
  const fCols = [
    { label: 'No', x: leftX, w: 7, align: 'center' as const },
    { label: 'Uraian Barang / Jasa', x: leftX + 7, w: 55.2, align: 'left' as const },
    { label: 'Spesifikasi', x: leftX + 62.2, w: 31, align: 'left' as const },
    { label: 'Vol', x: leftX + 93.2, w: 18, align: 'center' as const },
    { label: 'Harga Satuan', x: leftX + 111.2, w: 24, align: 'right' as const },
    { label: 'Jumlah', x: leftX + 135.2, w: 24, align: 'right' as const },
  ];

  const drawFakturTableHead = (hy: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.rect(leftX, hy, contentWidth, 6.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(15, 23, 42);
    for (const c of fCols) {
      const tx =
        c.align === 'center'
          ? c.x + c.w / 2
          : c.align === 'right'
            ? c.x + c.w - 1.5
            : c.x + 1.5;
      doc.text(c.label, tx, hy + 4.4, { align: c.align });
    }
    return hy + 6.5;
  };

  y = drawFakturTableHead(y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);

  spj.items.forEach((item, index) => {
    const nameLines = doc.splitTextToSize(item.namaBarang, fCols[1].w - 3) as string[];
    const specLines = doc.splitTextToSize(item.spesifikasi || '-', fCols[2].w - 3) as string[];
    const volLines = doc.splitTextToSize(`${item.volume} ${item.satuan}`, fCols[3].w - 2) as string[];
    const rowLines = Math.max(nameLines.length, specLines.length, volLines.length, 1);
    const rowH = Math.max(6.2, rowLines * 3.3 + 2.4);

    if (y + rowH > maxBottomY - 6) {
      doc.addPage('a4', 'portrait');
      y = drawFakturTableHead(PDF_MARGIN_MM);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
    }

    doc.setDrawColor(203, 213, 225);
    doc.rect(leftX, y, contentWidth, rowH);
    let cx = leftX;
    for (let i = 0; i < fCols.length - 1; i++) {
      cx += fCols[i].w;
      doc.line(cx, y, cx, y + rowH);
    }

    doc.setTextColor(15, 23, 42);
    doc.text(String(index + 1), fCols[0].x + fCols[0].w / 2, y + 4.2, { align: 'center' });
    doc.text(nameLines, fCols[1].x + 1.5, y + 3.9);
    doc.setTextColor(71, 85, 105);
    doc.text(specLines, fCols[2].x + 1.5, y + 3.9);
    doc.setTextColor(15, 23, 42);
    doc.text(volLines, fCols[3].x + fCols[3].w / 2, y + 3.9, { align: 'center' });
    doc.text(formatRupiah(item.hargaSatuan), fCols[4].x + fCols[4].w - 1.5, y + 4.2, {
      align: 'right',
    });
    doc.text(formatRupiah(item.jumlah), fCols[5].x + fCols[5].w - 1.5, y + 4.2, {
      align: 'right',
    });

    y += rowH;
  });

  if (y + 6.5 > maxBottomY) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM;
  }

  // Baris TOTAL NILAI TRANSAKSI di bagian bawah tabel Faktur
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.rect(leftX, y, contentWidth, 6.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAL NILAI TRANSAKSI', fCols[4].x + fCols[4].w - 1.5, y + 4.4, {
    align: 'right',
  });
  doc.text(formatRupiah(spj.jumlahBruto), fCols[5].x + fCols[5].w - 1.5, y + 4.4, {
    align: 'right',
  });

  y += 10;

  // Ringkasan Total, Pajak & Terbilang (tanpa duplikasi blok tanda tangan)
  const summaryW = 68;
  const summaryX = rightX - summaryW;
  const taxLines: Array<[string, number]> = [];
  if (spj.ppn > 0) taxLines.push(['PPN (11%)', spj.ppn]);
  if (spj.pph22 > 0) taxLines.push(['PPh Pasal 22', spj.pph22]);
  if (spj.pph23 > 0) taxLines.push(['PPh Pasal 23', spj.pph23]);
  if (spj.pph21 > 0) taxLines.push(['PPh Pasal 21', spj.pph21]);
  if ((spj.ppd || 0) > 0) taxLines.push(['PPD (Pajak Daerah)', spj.ppd || 0]);
  if (taxLines.length > 1) {
    const totalPajakPdf = spj.ppn + spj.pph21 + spj.pph22 + spj.pph23 + (spj.ppd || 0);
    taxLines.push(['Total Potongan Pajak', totalPajakPdf]);
  }

  const summaryH = 12.5 + taxLines.length * 3.8;
  if (y + summaryH > maxBottomY) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  const leftNoteMaxW = contentWidth - summaryW - 6;
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Terbilang: ${spj.terbilang}`, leftX, y + 3.8, { maxWidth: leftNoteMaxW });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Barang/jasa sebagaimana tercantum pada faktur ini telah diserahkan sesuai pesanan.',
    leftX,
    y + 11.2,
    { maxWidth: leftNoteMaxW }
  );

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(summaryX, y, summaryW, summaryH, 'FD');

  let sy = y + 4.1;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(51, 65, 85);
  doc.text('Subtotal / Bruto', summaryX + 2.8, sy);
  doc.text(formatRupiah(spj.jumlahBruto), rightX - 2.8, sy, { align: 'right' });

  for (const [label, val] of taxLines) {
    sy += 3.8;
    doc.text(label, summaryX + 2.8, sy);
    doc.text(formatRupiah(val), rightX - 2.8, sy, { align: 'right' });
  }

  sy += 2.4;
  doc.setDrawColor(148, 163, 184);
  doc.line(summaryX + 2, sy, rightX - 2, sy);
  sy += 3.9;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  const hasNettoDiff = spj.jumlahNetto !== spj.jumlahBruto;
  doc.text(hasNettoDiff ? 'Total Dibayar (Netto)' : 'Total Tagihan Faktur', summaryX + 2.8, sy);
  doc.text(formatRupiah(hasNettoDiff ? spj.jumlahNetto : spj.jumlahBruto), rightX - 2.8, sy, {
    align: 'right',
  });

  y += Math.max(summaryH, 14) + 7;
  if (y + 27 > maxBottomY) {
    doc.addPage('a4', 'portrait');
    y = PDF_MARGIN_MM + 4;
  }

  drawSignatureBlockCompact(
    doc,
    leftX,
    y,
    68,
    'Penerima / Bendahara BOSP,',
    s.namaBendahara,
    s.nipBendahara
  );
  drawSignatureBlockCompact(
    doc,
    rightX - 68,
    y,
    68,
    'Hormat Kami / Penyedia,',
    spj.penerima,
    '-'
  );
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
  } else if (kind === 'kuitansi_faktur') {
    await renderKuitansiFakturSinglePage(doc, spj, fmt);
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
      : kind === 'kuitansi_faktur'
        ? `KUITANSI-${fakturFilePrefix}-${safeCode}.pdf`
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

