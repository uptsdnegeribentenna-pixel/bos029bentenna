import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileCheck2,
  FileText,
  Printer,
} from 'lucide-react';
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
} from '../utils/bosLogic';
import { buildSpjPdf, type SpjDocType } from '../utils/pdfGenerator';
import { GoogleDriveExportModal } from './GoogleDriveExportModal';

interface SpjDocumentPreviewProps {
  spjList: SpjDocumentPackage[];
  selectedSpjId: string | null;
  onSelectSpj: (id: string) => void;
  onSavePdfArchive: (spjId: string, pdfBase64: string, fileName: string) => Promise<void>;
}

export const SpjDocumentPreview: React.FC<SpjDocumentPreviewProps> = ({
  spjList,
  selectedSpjId,
  onSelectSpj,
  onSavePdfArchive,
}) => {
  const [activeDocTab, setActiveDocTab] = useState<
    'kuitansi' | 'bast' | 'nota_pesanan' | 'faktur' | 'kuitansi_faktur'
  >('kuitansi');
  const [fakturFormatOverride, setFakturFormatOverride] = useState<FakturFormat | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const selectedSpj =
    spjList.find((s) => s.id === selectedSpjId) || spjList[0] || null;

  useEffect(() => {
    setFakturFormatOverride(null);
  }, [selectedSpj?.id]);

  const effectiveFakturFormat: FakturFormat = selectedSpj
    ? fakturFormatOverride || resolveFakturFormat(selectedSpj)
    : 'faktur_belanja';
  const isCombined = activeDocTab === 'kuitansi_faktur';

  const handleDownloadPdf = async (kind: SpjDocType) => {
    if (!selectedSpj) return;
    setExporting(kind);
    setExportSuccess(null);
    try {
      const { doc, base64, fileName } = await buildSpjPdf(selectedSpj, kind, {
        fakturFormat: effectiveFakturFormat,
      });
      doc.save(fileName);
      if (kind === 'paket_lengkap') {
        await onSavePdfArchive(selectedSpj.id, base64, fileName);
      }
      setExportSuccess(`File ${fileName} berhasil dibuat dan siap cetak.`);
    } finally {
      setExporting(null);
    }
  };

  if (!selectedSpj) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
        <FileText className="mx-auto h-10 w-10 text-slate-300" />
        <h3 className="mt-3 text-base font-semibold text-slate-900">Belum Ada Dokumen SPJ</h3>
        <p className="mt-1 text-sm text-slate-500">
          Impor Buku Kas Umum atau buat transaksi baru untuk menghasilkan Kuitansi, BAST, dan Nota Pesanan otomatis.
        </p>
      </div>
    );
  }

  const renderSignatureSlot = (
    title: string,
    nama: string,
    nip: string,
    compact = false
  ) => (
    <div className="flex flex-col items-center text-center">
      <p className={compact ? 'text-[11px] text-slate-700' : 'text-xs text-slate-700'}>
        {title}
      </p>
      <div className={compact ? 'my-1 h-9 w-36' : 'my-2 h-16 w-40'} />
      <p
        className={`border-b border-slate-800 px-3 pb-0.5 font-semibold text-slate-900 ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
      >
        {nama}
      </p>
      <p className="mt-0.5 font-mono text-[10px] text-slate-500">
        {nip && nip !== '-' ? `NIP. ${nip}` : 'Rekanan / Penyedia'}
      </p>
    </div>
  );

  const renderKopSuratHeader = (compact = false) => {
    const [kopLine1, kopLine2] = splitKopDinasLines(selectedSpj.sekolah);
    const s = selectedSpj.sekolah;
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
    return (
      <header className="pb-1 text-slate-950">
        <div className="flex items-center justify-between gap-3">
          <div
            className={`flex shrink-0 items-center justify-center ${
              compact ? 'h-12 w-12' : 'h-16 w-16'
            }`}
          >
            {s.logoKiri && (
              <img
                src={s.logoKiri}
                alt="Logo Pemerintah Daerah"
                className={`${compact ? 'max-h-12 max-w-12' : 'max-h-16 max-w-16'} object-contain`}
              />
            )}
          </div>
          <div className="flex-1 text-center leading-tight">
            <p
              className={`${
                compact ? 'text-[11px]' : 'text-[13px]'
              } font-medium tracking-wide uppercase`}
            >
              {kopLine1}
            </p>
            <p
              className={`${
                compact ? 'text-[11px]' : 'text-[13px]'
              } font-medium tracking-wide uppercase`}
            >
              {kopLine2}
            </p>
            <h2
              className={`mt-0.5 font-extrabold tracking-tight uppercase ${
                compact ? 'text-sm' : 'text-lg'
              }`}
            >
              {s.namaSekolah}
            </h2>
            {addrLine1 && (
              <p className={`mt-0.5 text-slate-800 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
                Alamat : {addrLine1}
              </p>
            )}
            {addrLine2 && (
              <p className={`text-slate-800 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
                {addrLine2}
              </p>
            )}
          </div>
          <div
            className={`flex shrink-0 items-center justify-center ${
              compact ? 'h-12 w-12' : 'h-16 w-16'
            }`}
          >
            {s.logoKanan && (
              <img
                src={s.logoKanan}
                alt="Logo Sekolah"
                className={`${compact ? 'max-h-12 max-w-12' : 'max-h-16 max-w-16'} object-contain`}
              />
            )}
          </div>
        </div>
        <div className={`${compact ? 'mt-1.5' : 'mt-2.5'} border-t-[2.5px] border-slate-950 pt-[2px]`}>
          <div className="border-t border-slate-950" />
        </div>
      </header>
    );
  };

  const renderKuitansiBody = (compact = false) => (
    <div className={`${compact ? 'mt-2' : 'mt-6'} text-slate-950`}>
      {compact && <div className="mb-2 border-t border-slate-900" />}
      <div className="text-center">
        <h3
          className={`font-bold tracking-[0.28em] text-slate-950 ${
            compact ? 'text-sm' : 'text-lg'
          }`}
        >
          KUITANSI
        </h3>
      </div>

      {/* Blok Metadata Kuitansi (Kiri Atas) */}
      <div
        className={`${
          compact ? 'mt-2.5 text-[11px] leading-tight' : 'mt-6 text-[13px] leading-snug'
        } w-full max-w-xs`}
      >
        <div className="grid grid-cols-[120px_10px_1fr] py-0.5">
          <span>Nomor</span>
          <span>:</span>
          <span className="font-mono">
            {extractKuitansiShortNumber(selectedSpj.nomorKuitansi, selectedSpj.noBuktiBku)}
          </span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr] py-0.5">
          <span>Tahun Anggaran</span>
          <span>:</span>
          <span>{selectedSpj.sekolah.tahunAnggaran}</span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr] py-0.5">
          <span>Nomor Bukti</span>
          <span>:</span>
          <span className="font-mono">{selectedSpj.noBuktiBku}</span>
        </div>
        <div className="grid grid-cols-[120px_10px_1fr] py-0.5">
          <span>Kode Rekening</span>
          <span>:</span>
          <span className="font-mono">{selectedSpj.kodeRekening}</span>
        </div>
        <div className="mt-1 border-b border-dashed border-slate-800" />
      </div>

      {/* Rincian Pembayaran dengan Garis Putus-putus */}
      <div
        className={`${
          compact ? 'mt-2.5 space-y-1.5 text-[11.5px] leading-snug' : 'mt-6 space-y-3.5 text-[13px] leading-relaxed'
        }`}
      >
        <div className="grid grid-cols-[150px_12px_1fr] items-start">
          <span>Telah terima dari</span>
          <span>:</span>
          <div className="border-b border-dashed border-slate-800 pb-0.5">
            Bendahara BOS {selectedSpj.sekolah.namaSekolah}
          </div>
        </div>
        <div className="grid grid-cols-[150px_12px_1fr] items-start">
          <span>Uang sejumlah</span>
          <span>:</span>
          <div className="border-b border-dashed border-slate-800 pb-0.5 font-bold italic">
            {selectedSpj.terbilang}
          </div>
        </div>
        <div className="grid grid-cols-[150px_12px_1fr] items-start">
          <span>Untuk Pembayaran</span>
          <span>:</span>
          <div className="border-b border-dashed border-slate-800 pb-0.5">
            {selectedSpj.uraianKegiatan}
          </div>
        </div>
      </div>

      {/* Kotak Jajar Genjang Nominal Rupiah */}
      <div className={`${compact ? 'mt-3 text-xs' : 'mt-6 text-[13px]'} flex items-center`}>
        <span className="w-[96px] shrink-0">Terbilang</span>
        <span className="w-[16px] shrink-0">:</span>
        <div
          className={`ml-1 inline-block -skew-x-12 border-[1.5px] border-slate-950 ${
            compact ? 'px-5 py-1' : 'px-7 py-1.5'
          }`}
        >
          <span
            className={`inline-block skew-x-12 font-bold italic tabular-nums text-slate-950 ${
              compact ? 'text-sm' : 'text-base'
            }`}
          >
            {formatRupiahDot(selectedSpj.jumlahBruto)}
          </span>
        </div>
      </div>

      {/* Blok Tanda Tangan 3 Kolom */}
      <div
        className={`${
          compact ? 'mt-4 gap-4 text-[11px]' : 'mt-10 gap-6 text-[13px]'
        } grid grid-cols-1 sm:grid-cols-3`}
      >
        <div className={compact ? 'sm:pt-3' : 'sm:pt-6'}>
          <p>Setuju bayar</p>
          <p>
            {/UPT/i.test(selectedSpj.sekolah.namaSekolah)
              ? 'Kepala UPT,'
              : 'Kepala Sekolah,'}
          </p>
          <div className={compact ? 'my-1 h-9' : 'my-2 h-16'} />
          <p className="inline-block border-b border-slate-950 font-bold">
            {selectedSpj.sekolah.namaKepalaSekolah}
          </p>
          <p className={`mt-0.5 ${compact ? 'text-[10px]' : 'text-xs'}`}>
            NIP. {selectedSpj.sekolah.nipKepalaSekolah}
          </p>
        </div>

        <div className={compact ? 'sm:pt-3' : 'sm:pt-6'}>
          <p>
            Lunas Bayar :{' '}
            {formatTanggalSlash(
              selectedSpj.tanggalLunasBayar || selectedSpj.tanggalKuitansi
            )}
          </p>
          <p>Bendahara BOSP,</p>
          <div className={compact ? 'my-1 h-9' : 'my-2 h-16'} />
          <p className="inline-block border-b border-slate-950 font-bold">
            {selectedSpj.sekolah.namaBendahara}
          </p>
          <p className={`mt-0.5 ${compact ? 'text-[10px]' : 'text-xs'}`}>
            NIP. {selectedSpj.sekolah.nipBendahara}
          </p>
        </div>

        <div>
          <p className="mb-0.5">
            {(
              selectedSpj.sekolah.kecamatan ||
              selectedSpj.sekolah.kabupaten.replace(/^Kab\.\s*/i, '')
            ).replace(/^(Kecamatan|Kec\.)\s+/i, '')}
            , {formatTanggalSlash(selectedSpj.tanggalKuitansi)}
          </p>
          <p className={compact ? 'mt-2' : 'mt-4'}>Yang Menerima,</p>
          <div className={compact ? 'my-1 h-9' : 'my-2 h-16'} />
          <p className="w-40 border-b border-dashed border-slate-800 pb-0.5 text-[11px] font-semibold text-slate-900">
            {selectedSpj.penerima}
          </p>
        </div>
      </div>

      {/* Catatan Ringkas Pajak */}
      {!compact &&
        selectedSpj.ppn +
          selectedSpj.pph21 +
          selectedSpj.pph22 +
          selectedSpj.pph23 +
          (selectedSpj.ppd || 0) >
          0 && (
        <div className="mt-8 border-t border-slate-200 pt-3 font-mono text-[10px] text-slate-500">
          <p>
            Potongan Pajak:{' '}
            {formatRupiah(
              selectedSpj.ppn +
                selectedSpj.pph21 +
                selectedSpj.pph22 +
                selectedSpj.pph23 +
                (selectedSpj.ppd || 0)
            )}
            {(selectedSpj.ppd || 0) > 0
              ? ` (PPD ${formatRupiah(selectedSpj.ppd || 0)})`
              : ''}{' '}
            · Netto: {formatRupiah(selectedSpj.jumlahNetto)}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left SPJ Package Selector */}
      <aside className="no-print space-y-3 xl:col-span-4">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Paket SPJ ({spjList.length})
            </h3>
            <p className="text-xs text-slate-500">
              Setiap paket otomatis berisi Kuitansi, BAST, Nota Pesanan &amp; Faktur Belanja
            </p>
          </div>
          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {spjList.map((item) => {
              const active = item.id === selectedSpj.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSpj(item.id)}
                  className={`w-full px-4 py-3.5 text-left transition-colors ${
                    active ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {item.noBuktiBku}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {formatRupiah(item.jumlahBruto)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-sm font-medium text-slate-800">
                    {item.penerima}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                    {item.uraianKegiatan}
                  </p>
                  <div className="mt-2 flex items-center gap-1.5 text-xs font-medium">
                    {item.pdfSavedAt ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Arsip PDF Tersimpan</span>
                      </>
                    ) : (
                      <>
                        <FileText className="h-3.5 w-3.5 text-teal-600" />
                        <span className="text-teal-700">Siap Cetak PDF</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Right Document Toolbar + A4 Sheet */}
      <section className="space-y-4 xl:col-span-8">
        <div className="no-print rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'kuitansi', label: 'Kuitansi' },
                  { id: 'bast', label: 'Berita Acara (BAST)' },
                  { id: 'nota_pesanan', label: 'Nota Pesanan' },
                  {
                    id: 'faktur',
                    label:
                      effectiveFakturFormat === 'honorarium'
                        ? 'Daftar Honorarium'
                        : effectiveFakturFormat === 'sppd'
                          ? 'Daftar SPPD'
                          : 'Faktur Belanja',
                  },
                  { id: 'kuitansi_faktur', label: 'Kuitansi + Faktur' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveDocTab(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    activeDocTab === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadPdf(activeDocTab)}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                {exporting === activeDocTab ? 'Menyusun...' : 'Unduh PDF Ini'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf('paket_lengkap')}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap transition-colors"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                {exporting === 'paket_lengkap' ? 'Menyimpan...' : 'Simpan Paket PDF (4-in-1)'}
              </button>
              <button
                type="button"
                onClick={() => setDriveModalOpen(true)}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap transition-colors disabled:opacity-60"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Ekspor ke Drive
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                aria-label="Cetak dokumen"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Printer className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span className="font-medium text-emerald-700">Siap Cetak PDF (Margin 2,54 cm)</span>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-slate-500">{selectedSpj.nomorKuitansi}</span>
            </div>
            {selectedSpj.pdfSavedAt && (
              <span className="text-xs text-emerald-700">
                Arsip PDF tersimpan ({new Date(selectedSpj.pdfSavedAt).toLocaleString('id-ID')})
              </span>
            )}
          </div>

          {exportSuccess && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
              {exportSuccess}
            </div>
          )}
        </div>

        {/* Printable A4 Sheet Preview */}
        <article
          className={`print-sheet rounded-xl border border-slate-200 bg-white shadow-sm ${
            isCombined ? 'p-6 sm:p-8' : 'p-8 sm:p-12'
          }`}
        >
          {/* Kop Surat Resmi Sekolah */}
          {(activeDocTab === 'kuitansi' ||
            activeDocTab === 'bast' ||
            activeDocTab === 'nota_pesanan' ||
            activeDocTab === 'kuitansi_faktur' ||
            (activeDocTab === 'faktur' && effectiveFakturFormat !== 'faktur_belanja')) &&
            renderKopSuratHeader(isCombined)}

          {(activeDocTab === 'kuitansi' || activeDocTab === 'kuitansi_faktur') &&
            renderKuitansiBody(isCombined)}

          {activeDocTab === 'bast' && (
            <div className="mt-6 space-y-5 text-sm">
              <div className="text-center">
                <h3 className="text-lg font-bold tracking-wide text-slate-900 underline underline-offset-4">
                  BERITA ACARA SERAH TERIMA BARANG / JASA
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-600">
                  Nomor: {selectedSpj.nomorBast}
                </p>
              </div>

              <p className="leading-relaxed text-slate-800">
                Pada hari ini <strong>{hariIndonesia(selectedSpj.tanggalBast)}</strong>, tanggal{' '}
                <strong>{formatTanggalIndonesia(selectedSpj.tanggalBast)}</strong> (tahun{' '}
                {parseIsoDateParts(selectedSpj.tanggalBast).year}), kami yang bertanda tangan di
                bawah ini:
              </p>

              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">1. PIHAK PERTAMA (Yang Menyerahkan)</p>
                  <p className="text-slate-700">
                    Nama / Penyedia: {selectedSpj.penerima} · Alamat: {selectedSpj.alamatPenerima}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">2. PIHAK KEDUA (Yang Menerima)</p>
                  <p className="text-slate-700">
                    Nama: {selectedSpj.sekolah.namaPengurusBarang} · Jabatan: Pengurus Barang{' '}
                    {selectedSpj.sekolah.namaSekolah} · NIP: {selectedSpj.sekolah.nipPengurusBarang}
                  </p>
                </div>
              </div>

              <p className="text-slate-800">
                Berdasarkan Nota Pesanan Nomor{' '}
                <span className="font-mono font-medium">{selectedSpj.nomorNotaPesanan}</span>, PIHAK
                PERTAMA telah menyerahkan kepada PIHAK KEDUA dalam keadaan baik dan lengkap:
              </p>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead className="bg-slate-100 text-slate-900">
                    <tr>
                      <th className="border border-slate-300 px-2.5 py-2 text-center">No</th>
                      <th className="border border-slate-300 px-3 py-2 text-left">Uraian Barang / Jasa</th>
                      <th className="border border-slate-300 px-3 py-2 text-left">Spesifikasi</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-center">Vol</th>
                      <th className="border border-slate-300 px-3 py-2 text-right">Harga Satuan</th>
                      <th className="border border-slate-300 px-3 py-2 text-right">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSpj.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 px-2.5 py-2 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 font-medium text-slate-900">
                          {it.namaBarang}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-slate-600">
                          {it.spesifikasi}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-center tabular-nums">
                          {it.volume} {it.satuan}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">
                          {formatRupiah(it.hargaSatuan)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">
                          {formatRupiah(it.jumlah)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td colSpan={5} className="border border-slate-300 px-3 py-2 text-right">
                        TOTAL NILAI SERAH TERIMA
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">
                        {formatRupiah(selectedSpj.jumlahBruto)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="grid grid-cols-1 gap-6 pt-4 sm:grid-cols-3">
                {renderSignatureSlot(
                  'PIHAK PERTAMA (Penyedia),',
                  selectedSpj.penerima,
                  '-'
                )}
                {renderSignatureSlot(
                  'PIHAK KEDUA (Penerima),',
                  selectedSpj.sekolah.namaPengurusBarang,
                  selectedSpj.sekolah.nipPengurusBarang
                )}
                {renderSignatureSlot(
                  'Mengetahui, Kepala Sekolah',
                  selectedSpj.sekolah.namaKepalaSekolah,
                  selectedSpj.sekolah.nipKepalaSekolah
                )}
              </div>
            </div>
          )}

          {activeDocTab === 'nota_pesanan' && (
            <div className="mt-6 space-y-5 text-sm">
              <div className="text-center">
                <h3 className="text-lg font-bold tracking-wide text-slate-900 underline underline-offset-4">
                  NOTA PESANAN BARANG / JASA
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-600">
                  Nomor: {selectedSpj.nomorNotaPesanan}
                </p>
              </div>

              <div className="flex flex-wrap justify-between gap-4 text-xs">
                <div>
                  <p className="text-slate-500">Kepada Yth.</p>
                  <p className="text-sm font-semibold text-slate-900">{selectedSpj.penerima}</p>
                  <p className="text-slate-600">{selectedSpj.alamatPenerima}</p>
                </div>
                <div className="text-right">
                  <p className="text-slate-600">
                    Tanggal Pesanan: <strong>{formatTanggalIndonesia(selectedSpj.tanggalNotaPesanan)}</strong>
                  </p>
                  <p className="text-slate-600">
                    Batas Pengiriman: <strong>{formatTanggalIndonesia(selectedSpj.batasPengiriman)}</strong>
                  </p>
                </div>
              </div>

              <p className="text-slate-800">
                Mohon dikirimkan barang/jasa untuk keperluan{' '}
                <strong>{selectedSpj.uraianKegiatan}</strong> (Sumber Dana BOS TA{' '}
                {selectedSpj.sekolah.tahunAnggaran}) dengan rincian berikut:
              </p>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead className="bg-slate-100 text-slate-900">
                    <tr>
                      <th className="border border-slate-300 px-2.5 py-2 text-center">No</th>
                      <th className="border border-slate-300 px-3 py-2 text-left">Nama Barang / Jasa</th>
                      <th className="border border-slate-300 px-3 py-2 text-left">Spesifikasi</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-center">Vol</th>
                      <th className="border border-slate-300 px-3 py-2 text-right">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSpj.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 px-2.5 py-2 text-center tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 font-medium text-slate-900">
                          {it.namaBarang}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-slate-600">
                          {it.spesifikasi}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-center tabular-nums">
                          {it.volume} {it.satuan}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">
                          {formatRupiah(it.jumlah)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td colSpan={4} className="border border-slate-300 px-3 py-2 text-right">
                        TOTAL PESANAN
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">
                        {formatRupiah(selectedSpj.jumlahBruto)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <p className="text-xs italic text-slate-600">
                Terbilang: {selectedSpj.terbilang}
              </p>

              <div className="grid grid-cols-1 gap-6 pt-4 sm:grid-cols-2">
                {renderSignatureSlot(
                  'Pemesan / Kepala Sekolah,',
                  selectedSpj.sekolah.namaKepalaSekolah,
                  selectedSpj.sekolah.nipKepalaSekolah
                )}
                {renderSignatureSlot(
                  'Bendahara Dana BOS,',
                  selectedSpj.sekolah.namaBendahara,
                  selectedSpj.sekolah.nipBendahara
                )}
              </div>
            </div>
          )}

          {(activeDocTab === 'faktur' || activeDocTab === 'kuitansi_faktur') && (
            <div
              className={`text-slate-900 ${
                isCombined
                  ? 'mt-5 space-y-3 border-t border-slate-900 pt-4 text-xs'
                  : 'space-y-5 text-sm'
              }`}
            >
              {/* Switcher Format Faktur (tidak tercetak saat print PDF) */}
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-medium text-slate-600">Format Faktur / Daftar:</span>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'faktur_belanja', label: 'Faktur Belanja' },
                      { id: 'honorarium', label: 'Daftar Honorarium' },
                      { id: 'sppd', label: 'Daftar SPPD' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFakturFormatOverride(opt.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        effectiveFakturFormat === opt.id
                          ? 'bg-teal-700 text-white shadow-sm'
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {effectiveFakturFormat === 'honorarium' &&
                (() => {
                  const tanggalDoc =
                    selectedSpj.tanggalLunasBayar ||
                    selectedSpj.tanggalFaktur ||
                    selectedSpj.tanggalKuitansi;
                  const itemBrutoSum = selectedSpj.items.reduce(
                    (sum, it) => sum + Math.round(it.jumlah || 0),
                    0
                  );
                  const itemPph21Sum = selectedSpj.items.reduce(
                    (sum, it) => sum + Math.max(0, Math.round(Number(it.pajakPph21) || 0)),
                    0
                  );
                  const totalBruto = itemBrutoSum > 0 ? itemBrutoSum : selectedSpj.jumlahBruto;
                  const totalPph21 = itemPph21Sum > 0 ? itemPph21Sum : selectedSpj.pph21;
                  const totalNetto = Math.max(0, totalBruto - totalPph21);

                  return (
                    <div className="mt-5 space-y-5">
                      <div className="text-center">
                        <h3 className="text-lg font-bold tracking-wide text-slate-950 uppercase underline underline-offset-4">
                          DAFTAR PENERIMAAN HONORARIUM
                        </h3>
                        <p className="mt-1 font-mono text-xs text-slate-600">
                          Nomor: {resolveNomorFaktur(selectedSpj)} · No. Bukti BKU:{' '}
                          {selectedSpj.noBuktiBku}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
                        <div className="grid grid-cols-[140px_10px_1fr]">
                          <span className="text-slate-600">Kegiatan / Uraian</span>
                          <span>:</span>
                          <span className="font-semibold text-slate-900">
                            {selectedSpj.uraianKegiatan}
                          </span>
                        </div>
                        <div className="grid grid-cols-[140px_10px_1fr]">
                          <span className="text-slate-600">Kode Keg. / Rek.</span>
                          <span>:</span>
                          <span className="font-mono text-slate-800">
                            {selectedSpj.kodeKegiatan} · {selectedSpj.kodeRekening} (TA{' '}
                            {selectedSpj.sekolah.tahunAnggaran})
                          </span>
                        </div>
                        <div className="grid grid-cols-[140px_10px_1fr]">
                          <span className="text-slate-600">Tanggal Pembayaran</span>
                          <span>:</span>
                          <span className="font-medium text-slate-900">
                            {formatTanggalIndonesia(tanggalDoc)}
                          </span>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse border border-slate-300 text-xs">
                          <thead className="bg-slate-100 text-slate-900">
                            <tr>
                              <th className="border border-slate-300 px-2 py-2 text-center">No</th>
                              <th className="border border-slate-300 px-2.5 py-2 text-left">
                                Nama Penerima
                              </th>
                              <th className="border border-slate-300 px-2.5 py-2 text-left">
                                Jabatan / Tugas
                              </th>
                              <th className="border border-slate-300 px-2 py-2 text-center">Vol</th>
                              <th className="border border-slate-300 px-2.5 py-2 text-right">
                                Besaran
                              </th>
                              <th className="border border-slate-300 px-2.5 py-2 text-right">
                                Bruto
                              </th>
                              <th className="border border-slate-300 px-2.5 py-2 text-right">
                                PPh 21
                              </th>
                              <th className="border border-slate-300 px-2.5 py-2 text-right">
                                Diterima (Netto)
                              </th>
                              <th className="w-32 border border-slate-300 px-2.5 py-2 text-center">
                                Tanda Tangan
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedSpj.items.map((it, idx) => {
                              const rowBruto = Math.max(0, Math.round(it.jumlah || 0));
                              const rowPph21 = Math.max(0, Math.round(Number(it.pajakPph21) || 0));
                              const rowNetto = Math.max(0, rowBruto - rowPph21);
                              return (
                                <tr key={idx}>
                                  <td className="border border-slate-300 px-2 py-2.5 text-center tabular-nums">
                                    {idx + 1}
                                  </td>
                                  <td className="border border-slate-300 px-2.5 py-2.5 font-medium text-slate-900">
                                    {it.namaBarang || selectedSpj.penerima}
                                  </td>
                                  <td className="border border-slate-300 px-2.5 py-2.5 text-slate-700">
                                    <p>{it.jabatanPeran?.trim() || '-'}</p>
                                    {it.spesifikasi && it.spesifikasi !== '-' && (
                                      <p className="text-[11px] text-slate-500">{it.spesifikasi}</p>
                                    )}
                                  </td>
                                  <td className="border border-slate-300 px-2 py-2.5 text-center tabular-nums whitespace-nowrap">
                                    {it.volume} {it.satuan}
                                  </td>
                                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                    {formatRupiah(it.hargaSatuan)}
                                  </td>
                                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                    {formatRupiah(rowBruto)}
                                  </td>
                                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-amber-800">
                                    {formatRupiah(rowPph21)}
                                  </td>
                                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-slate-950">
                                    {formatRupiah(rowNetto)}
                                  </td>
                                  <td className="border border-slate-300 px-2.5 py-2.5 align-bottom font-mono text-[11px] text-slate-600">
                                    <div
                                      className={`flex ${
                                        idx % 2 === 0 ? 'justify-start' : 'justify-end'
                                      }`}
                                    >
                                      <span>{idx + 1}. ............</span>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 font-bold text-slate-950">
                              <td
                                colSpan={5}
                                className="border border-slate-300 px-3 py-2 text-right"
                              >
                                JUMLAH TOTAL
                              </td>
                              <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatRupiah(totalBruto)}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap text-amber-800">
                                {formatRupiah(totalPph21)}
                              </td>
                              <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap text-teal-800">
                                {formatRupiah(totalNetto)}
                              </td>
                              <td className="border border-slate-300 px-2 py-2" />
                            </tr>
                          </tfoot>
                        </table>
                      </div>

                      <div className="space-y-1 text-xs">
                        <p className="italic text-slate-700">
                          <strong>Terbilang:</strong> {terbilang(totalBruto)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Total Diterima Bersih (Netto):{' '}
                          <strong className="font-mono text-slate-800">
                            {formatRupiah(totalNetto)}
                          </strong>{' '}
                          (Potongan PPh 21: {formatRupiah(totalPph21)})
                        </p>
                      </div>

                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 ${
                          isCombined ? 'gap-4 pt-2' : 'gap-6 pt-4'
                        }`}
                      >
                        {renderSignatureSlot(
                          'Mengetahui / Setuju Bayar, Kepala Sekolah,',
                          selectedSpj.sekolah.namaKepalaSekolah,
                          selectedSpj.sekolah.nipKepalaSekolah,
                          isCombined
                        )}
                        {renderSignatureSlot(
                          `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP,`,
                          selectedSpj.sekolah.namaBendahara,
                          selectedSpj.sekolah.nipBendahara,
                          isCombined
                        )}
                      </div>
                    </div>
                  );
                })()}

              {effectiveFakturFormat === 'sppd' &&
                (() => {
                  const tanggalDoc =
                    selectedSpj.tanggalLunasBayar ||
                    selectedSpj.tanggalFaktur ||
                    selectedSpj.tanggalKuitansi;
                  const itemSum = selectedSpj.items.reduce(
                    (sum, it) => sum + Math.round(it.jumlah || 0),
                    0
                  );
                  const totalSppd = itemSum > 0 ? itemSum : selectedSpj.jumlahBruto;

                  return (
                    <div className="mt-5 space-y-5">
                      <div className="text-center">
                        <h3 className="text-lg font-bold tracking-wide text-slate-950 uppercase underline underline-offset-4">
                          DAFTAR PENERIMAAN BIAYA PERJALANAN DINAS (SPPD)
                        </h3>
                        <p className="mt-1 font-mono text-xs text-slate-600">
                          Nomor: {resolveNomorFaktur(selectedSpj)} · No. Bukti BKU:{' '}
                          {selectedSpj.noBuktiBku}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
                        <div className="grid grid-cols-[140px_10px_1fr]">
                          <span className="text-slate-600">Keperluan / Tugas</span>
                          <span>:</span>
                          <span className="font-semibold text-slate-900">
                            {selectedSpj.uraianKegiatan}
                          </span>
                        </div>
                        <div className="grid grid-cols-[140px_10px_1fr]">
                          <span className="text-slate-600">Kode Keg. / Rek.</span>
                          <span>:</span>
                          <span className="font-mono text-slate-800">
                            {selectedSpj.kodeKegiatan} · {selectedSpj.kodeRekening} (TA{' '}
                            {selectedSpj.sekolah.tahunAnggaran})
                          </span>
                        </div>
                        <div className="grid grid-cols-[140px_10px_1fr]">
                          <span className="text-slate-600">Tanggal Pembayaran</span>
                          <span>:</span>
                          <span className="font-medium text-slate-900">
                            {formatTanggalIndonesia(tanggalDoc)}
                          </span>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse border border-slate-300 text-xs">
                          <thead className="bg-slate-100 text-slate-900">
                            <tr>
                              <th className="border border-slate-300 px-2 py-2 text-center">No</th>
                              <th className="border border-slate-300 px-3 py-2 text-left">
                                Nama Pelaksana / NIP
                              </th>
                              <th className="border border-slate-300 px-3 py-2 text-left">
                                Tujuan &amp; Rincian Biaya
                              </th>
                              <th className="border border-slate-300 px-2.5 py-2 text-center">
                                Lama / Vol
                              </th>
                              <th className="border border-slate-300 px-3 py-2 text-right">
                                Tarif Satuan
                              </th>
                              <th className="border border-slate-300 px-3 py-2 text-right">
                                Jumlah Diterima
                              </th>
                              <th className="w-32 border border-slate-300 px-2.5 py-2 text-center">
                                Tanda Tangan
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedSpj.items.map((it, idx) => (
                              <tr key={idx}>
                                <td className="border border-slate-300 px-2 py-2.5 text-center tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="border border-slate-300 px-3 py-2.5">
                                  <p className="font-medium text-slate-900">
                                    {it.namaBarang || selectedSpj.penerima}
                                  </p>
                                  {it.nipGolongan && (
                                    <p className="font-mono text-[11px] text-slate-500">
                                      NIP/Gol: {it.nipGolongan}
                                    </p>
                                  )}
                                </td>
                                <td className="border border-slate-300 px-3 py-2.5 text-slate-700">
                                  <p className="font-medium text-slate-800">
                                    {it.tujuanTanggal?.trim() || selectedSpj.uraianKegiatan}
                                  </p>
                                  {it.spesifikasi && it.spesifikasi !== '-' && (
                                    <p className="text-[11px] text-slate-500">{it.spesifikasi}</p>
                                  )}
                                </td>
                                <td className="border border-slate-300 px-2.5 py-2.5 text-center tabular-nums whitespace-nowrap">
                                  {it.volume} {it.satuan}
                                </td>
                                <td className="border border-slate-300 px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                  {formatRupiah(it.hargaSatuan)}
                                </td>
                                <td className="border border-slate-300 px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-slate-950">
                                  {formatRupiah(it.jumlah)}
                                </td>
                                <td className="border border-slate-300 px-2.5 py-2.5 align-bottom font-mono text-[11px] text-slate-600">
                                  <div
                                    className={`flex ${
                                      idx % 2 === 0 ? 'justify-start' : 'justify-end'
                                    }`}
                                  >
                                    <span>{idx + 1}. ............</span>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 font-bold text-slate-950">
                              <td
                                colSpan={5}
                                className="border border-slate-300 px-3 py-2 text-right"
                              >
                                TOTAL BIAYA PERJALANAN DINAS (SPPD)
                              </td>
                              <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-teal-800">
                                {formatRupiah(totalSppd)}
                              </td>
                              <td className="border border-slate-300 px-2 py-2" />
                            </tr>
                          </tfoot>
                        </table>
                      </div>

                      <div className="space-y-1 text-xs">
                        <p className="italic text-slate-700">
                          <strong>Terbilang:</strong> {terbilang(totalSppd)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Biaya perjalanan dinas telah dibayarkan sesuai bukti pengeluaran riil / surat tugas (bebas potongan pajak).
                        </p>
                      </div>

                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 ${
                          isCombined ? 'gap-4 pt-2' : 'gap-6 pt-4'
                        }`}
                      >
                        {renderSignatureSlot(
                          'Mengetahui / KPA, Kepala Sekolah,',
                          selectedSpj.sekolah.namaKepalaSekolah,
                          selectedSpj.sekolah.nipKepalaSekolah,
                          isCombined
                        )}
                        {renderSignatureSlot(
                          `Lunas Bayar ${formatTanggalSlash(tanggalDoc)}, Bendahara BOSP,`,
                          selectedSpj.sekolah.namaBendahara,
                          selectedSpj.sekolah.nipBendahara,
                          isCombined
                        )}
                      </div>
                    </div>
                  );
                })()}

              {effectiveFakturFormat === 'faktur_belanja' && (
                <>
                  {/* Header Rekanan / Toko & Nomor Faktur */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
                    <div>
                      <p className="text-[10px] font-bold tracking-widest uppercase text-slate-500">
                        Penyedia Barang / Jasa
                      </p>
                      <h3 className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-950 uppercase">
                        {selectedSpj.penerima}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {selectedSpj.alamatPenerima}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        NPWP:{' '}
                        {selectedSpj.npwpPenerima && selectedSpj.npwpPenerima !== '-'
                          ? selectedSpj.npwpPenerima
                          : 'Non-NPWP'}
                      </p>
                    </div>

                    <div className="text-right">
                      <h4 className="text-xl font-extrabold tracking-wider text-slate-950 uppercase">
                        FAKTUR BELANJA
                      </h4>
                      <div className="mt-1.5 space-y-0.5 text-xs text-slate-700">
                        <p>
                          No. Faktur:{' '}
                          <span className="font-mono font-semibold text-slate-950">
                            {resolveNomorFaktur(selectedSpj)}
                          </span>
                        </p>
                        <p>
                          Tanggal:{' '}
                          <strong>
                            {formatTanggalIndonesia(
                              selectedSpj.tanggalFaktur || selectedSpj.tanggalBast
                            )}
                          </strong>
                        </p>
                        <p>
                          Ref. Nota Pesanan:{' '}
                          <span className="font-mono">{selectedSpj.nomorNotaPesanan}</span>
                        </p>
                        <p>
                          No. Bukti BKU:{' '}
                          <span className="font-mono">{selectedSpj.noBuktiBku}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Blok Kepada Yth. & Info Kegiatan */}
                  <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Kepada Yth.
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900">
                        Bendahara BOSP {selectedSpj.sekolah.namaSekolah}
                      </p>
                      <p className="text-slate-600">
                        {selectedSpj.sekolah.alamat}
                        {selectedSpj.sekolah.kabupaten ? `, ${selectedSpj.sekolah.kabupaten}` : ''}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        NPSN: {selectedSpj.sekolah.npsn} · TA {selectedSpj.sekolah.tahunAnggaran}
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Keperluan / Uraian Transaksi
                      </p>
                      <p className="mt-0.5 font-medium text-slate-900">
                        {selectedSpj.uraianKegiatan}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        Keg: {selectedSpj.kodeKegiatan} · Rek: {selectedSpj.kodeRekening}
                      </p>
                    </div>
                  </div>

                  {/* Tabel Rincian Belanja Barang / Transaksi */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse border border-slate-300 text-xs">
                      <thead className="bg-slate-100 text-slate-900">
                        <tr>
                          <th className="border border-slate-300 px-2.5 py-2 text-center">No</th>
                          <th className="border border-slate-300 px-3 py-2 text-left">
                            Uraian Barang / Jasa
                          </th>
                          <th className="border border-slate-300 px-3 py-2 text-left">
                            Spesifikasi
                          </th>
                          <th className="border border-slate-300 px-2.5 py-2 text-center">Vol</th>
                          <th className="border border-slate-300 px-3 py-2 text-right">
                            Harga Satuan
                          </th>
                          <th className="border border-slate-300 px-3 py-2 text-right">Jumlah</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSpj.items.map((it, idx) => (
                          <tr key={idx}>
                            <td className="border border-slate-300 px-2.5 py-2 text-center tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 font-medium text-slate-900">
                              {it.namaBarang}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-slate-600">
                              {it.spesifikasi}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-2 text-center tabular-nums whitespace-nowrap">
                              {it.volume} {it.satuan}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatRupiah(it.hargaSatuan)}
                            </td>
                            <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatRupiah(it.jumlah)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 font-bold text-slate-950">
                          <td
                            colSpan={5}
                            className="border border-slate-300 px-3 py-2 text-right"
                          >
                            TOTAL NILAI TRANSAKSI
                          </td>
                          <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatRupiah(selectedSpj.jumlahBruto)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Ringkasan Total, Pajak & Terbilang */}
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="max-w-md space-y-1 text-xs">
                      <p className="italic text-slate-700">
                        <strong>Terbilang:</strong> {selectedSpj.terbilang}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Barang/jasa sebagaimana tercantum pada faktur ini telah diserahkan sesuai pesanan.
                      </p>
                    </div>

                    <div className="w-full max-w-xs space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Subtotal / Nilai Bruto</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          {formatRupiah(selectedSpj.jumlahBruto)}
                        </span>
                      </div>
                      {selectedSpj.ppn > 0 && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>PPN (11%)</span>
                          <span className="font-mono tabular-nums">
                            {formatRupiah(selectedSpj.ppn)}
                          </span>
                        </div>
                      )}
                      {selectedSpj.pph22 > 0 && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>PPh Pasal 22</span>
                          <span className="font-mono tabular-nums">
                            {formatRupiah(selectedSpj.pph22)}
                          </span>
                        </div>
                      )}
                      {selectedSpj.pph23 > 0 && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>PPh Pasal 23</span>
                          <span className="font-mono tabular-nums">
                            {formatRupiah(selectedSpj.pph23)}
                          </span>
                        </div>
                      )}
                      {selectedSpj.pph21 > 0 && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>PPh Pasal 21</span>
                          <span className="font-mono tabular-nums">
                            {formatRupiah(selectedSpj.pph21)}
                          </span>
                        </div>
                      )}
                      {(selectedSpj.ppd || 0) > 0 && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>PPD (Pajak Daerah)</span>
                          <span className="font-mono tabular-nums">
                            {formatRupiah(selectedSpj.ppd || 0)}
                          </span>
                        </div>
                      )}
                      {selectedSpj.ppn +
                        selectedSpj.pph21 +
                        selectedSpj.pph22 +
                        selectedSpj.pph23 +
                        (selectedSpj.ppd || 0) >
                        0 && (
                        <div className="flex items-center justify-between border-t border-slate-200 pt-1 font-medium text-slate-700">
                          <span>Total Potongan Pajak</span>
                          <span className="font-mono tabular-nums">
                            {formatRupiah(
                              selectedSpj.ppn +
                                selectedSpj.pph21 +
                                selectedSpj.pph22 +
                                selectedSpj.pph23 +
                                (selectedSpj.ppd || 0)
                            )}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-slate-300 pt-1.5 font-bold text-slate-950">
                        <span>
                          {selectedSpj.jumlahNetto !== selectedSpj.jumlahBruto
                            ? 'Total Dibayar (Netto)'
                            : 'Total Tagihan Faktur'}
                        </span>
                        <span className="font-mono text-sm tabular-nums text-teal-800">
                          {formatRupiah(
                            selectedSpj.jumlahNetto !== selectedSpj.jumlahBruto
                              ? selectedSpj.jumlahNetto
                              : selectedSpj.jumlahBruto
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Blok Tanda Tangan Faktur (hanya pada tab Faktur terpisah; pada Kuitansi+Faktur tanda tangan sudah di Kuitansi atas) */}
                  {!isCombined && (
                    <div className="grid grid-cols-1 gap-6 pt-4 sm:grid-cols-2">
                      {renderSignatureSlot(
                        'Penerima / Bendahara BOSP,',
                        selectedSpj.sekolah.namaBendahara,
                        selectedSpj.sekolah.nipBendahara
                      )}
                      {renderSignatureSlot(
                        'Hormat Kami / Penyedia,',
                        selectedSpj.penerima,
                        '-'
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </article>
      </section>

      <GoogleDriveExportModal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        spjList={spjList}
        activeSpj={selectedSpj}
        activeDocTab={activeDocTab}
        activeFakturFormat={effectiveFakturFormat}
        defaultScope="single_bundle"
        onSavePdfArchive={onSavePdfArchive}
      />
    </div>
  );
};
