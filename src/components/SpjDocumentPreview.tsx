import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  PenTool,
  Printer,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import type { DigitalSignature, SpjDocumentPackage, UserRole } from '../types/bos';
import {
  formatRupiah,
  formatTanggalIndonesia,
  hariIndonesia,
  parseIsoDateParts,
} from '../utils/bosLogic';
import { buildSpjPdf, type SpjDocType } from '../utils/pdfGenerator';

interface SpjDocumentPreviewProps {
  spjList: SpjDocumentPackage[];
  selectedSpjId: string | null;
  onSelectSpj: (id: string) => void;
  activeRole: UserRole;
  onOpenSignModal: (spj: SpjDocumentPackage) => void;
  onSavePdfArchive: (spjId: string, pdfBase64: string, fileName: string) => Promise<void>;
}

const STATUS_META: Record<
  SpjDocumentPackage['status'],
  { label: string; textClass: string; icon: React.ReactNode }
> = {
  draft: {
    label: 'Draf Belum Diajukan',
    textClass: 'text-slate-600',
    icon: <FileText className="h-4 w-4 text-slate-500" />,
  },
  menunggu_verifikasi: {
    label: 'Menunggu Verifikasi Kepala Sekolah',
    textClass: 'text-amber-700',
    icon: <Clock className="h-4 w-4 text-amber-600" />,
  },
  terverifikasi: {
    label: 'Terverifikasi & Sah Dicetak',
    textClass: 'text-emerald-700',
    icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
  },
  perlu_revisi: {
    label: 'Dikembalikan — Perlu Revisi',
    textClass: 'text-red-700',
    icon: <AlertTriangle className="h-4 w-4 text-red-600" />,
  },
};

export const SpjDocumentPreview: React.FC<SpjDocumentPreviewProps> = ({
  spjList,
  selectedSpjId,
  onSelectSpj,
  onOpenSignModal,
  onSavePdfArchive,
}) => {
  const [activeDocTab, setActiveDocTab] = useState<'kuitansi' | 'bast' | 'nota_pesanan'>('kuitansi');
  const [qrUrl, setQrUrl] = useState<string>('');
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  const selectedSpj =
    spjList.find((s) => s.id === selectedSpjId) || spjList[0] || null;

  useEffect(() => {
    if (!selectedSpj) return;
    const payload = JSON.stringify({
      app: 'SI-BOS',
      doc: activeDocTab.toUpperCase(),
      no:
        activeDocTab === 'kuitansi'
          ? selectedSpj.nomorKuitansi
          : activeDocTab === 'bast'
            ? selectedSpj.nomorBast
            : selectedSpj.nomorNotaPesanan,
      hash: selectedSpj.documentHash,
      status: selectedSpj.status,
      nilai: selectedSpj.jumlahBruto,
    });
    QRCode.toDataURL(payload, { width: 120, margin: 1 })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [selectedSpj, activeDocTab]);

  const handleDownloadPdf = async (kind: SpjDocType) => {
    if (!selectedSpj) return;
    setExporting(kind);
    setExportSuccess(null);
    try {
      const { doc, base64, fileName } = await buildSpjPdf(selectedSpj, kind);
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

  const meta = STATUS_META[selectedSpj.status];

  const renderSignatureSlot = (
    title: string,
    nama: string,
    nip: string,
    sig?: DigitalSignature
  ) => (
    <div className="flex flex-col items-center text-center">
      <p className="text-xs text-slate-700">{title}</p>
      <div className="my-2 flex h-16 w-40 items-center justify-center">
        {sig?.signatureDataUrl ? (
          <img
            src={sig.signatureDataUrl}
            alt={`Tanda tangan ${nama}`}
            className="max-h-14 max-w-full object-contain"
          />
        ) : (
          <span className="text-[11px] italic text-slate-400">Belum ditandatangani</span>
        )}
      </div>
      {sig && (
        <span className="mb-1 font-mono text-[10px] font-medium text-teal-700">
          {sig.verificationCode}
        </span>
      )}
      <p className="border-b border-slate-800 px-3 pb-0.5 text-xs font-semibold text-slate-900">
        {nama}
      </p>
      <p className="mt-0.5 font-mono text-[10px] text-slate-500">
        {nip && nip !== '-' ? `NIP. ${nip}` : 'Rekanan / Penyedia'}
      </p>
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
              Setiap paket otomatis berisi Kuitansi, BAST &amp; Nota Pesanan
            </p>
          </div>
          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {spjList.map((item) => {
              const active = item.id === selectedSpj.id;
              const st = STATUS_META[item.status];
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
                    {st.icon}
                    <span className={st.textClass}>{st.label}</span>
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
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'kuitansi', label: 'Kuitansi' },
                  { id: 'bast', label: 'Berita Acara (BAST)' },
                  { id: 'nota_pesanan', label: 'Nota Pesanan' },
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
                onClick={() => onOpenSignModal(selectedSpj)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap transition-colors"
              >
                <PenTool className="h-3.5 w-3.5" />
                Tanda Tangan Digital
              </button>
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
                {exporting === 'paket_lengkap' ? 'Menyimpan...' : 'Simpan Paket PDF (3-in-1)'}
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
              {meta.icon}
              <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-slate-500">TTE: {selectedSpj.documentHash}</span>
            </div>
            {selectedSpj.pdfSavedAt && (
              <span className="text-xs text-emerald-700">
                Arsip PDF tersimpan ({new Date(selectedSpj.pdfSavedAt).toLocaleString('id-ID')})
              </span>
            )}
          </div>

          {selectedSpj.catatanRevisi && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <strong>Catatan Revisi Verifikator:</strong> {selectedSpj.catatanRevisi}
            </div>
          )}

          {exportSuccess && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
              {exportSuccess}
            </div>
          )}
        </div>

        {/* Printable A4 Sheet Preview */}
        <article className="print-sheet rounded-xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
          {/* Kop Surat */}
          <header className="border-b-2 border-slate-900 pb-4 text-center">
            <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
              {selectedSpj.sekolah.kopDinas}
            </p>
            <h2 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 uppercase">
              {selectedSpj.sekolah.namaSekolah}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {[
                selectedSpj.sekolah.alamat,
                selectedSpj.sekolah.kecamatan &&
                !/kec\./i.test(selectedSpj.sekolah.alamat)
                  ? `Kec. ${selectedSpj.sekolah.kecamatan}`
                  : '',
                selectedSpj.sekolah.kabupaten,
                [selectedSpj.sekolah.provinsi, selectedSpj.sekolah.kodePos]
                  .filter((x) => x && x !== '-')
                  .join(' '),
              ]
                .filter((x) => x && x !== '-')
                .join(', ')}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              {[
                `NPSN: ${selectedSpj.sekolah.npsn}`,
                selectedSpj.sekolah.telepon && selectedSpj.sekolah.telepon !== '-'
                  ? `Telp: ${selectedSpj.sekolah.telepon}`
                  : '',
                selectedSpj.sekolah.email && selectedSpj.sekolah.email !== '-'
                  ? `Email: ${selectedSpj.sekolah.email}`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </header>

          {activeDocTab === 'kuitansi' && (
            <div className="mt-6 space-y-6">
              <div className="text-center">
                <h3 className="text-lg font-bold tracking-wide text-slate-900 underline underline-offset-4">
                  KUITANSI / TANDA BUKTI PEMBAYARAN
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-600">
                  Nomor: {selectedSpj.nomorKuitansi} · No. BKU: {selectedSpj.noBuktiBku} · Kode Rek:{' '}
                  {selectedSpj.kodeRekening}
                </p>
              </div>

              <div className="rounded-lg border border-slate-300 p-5 text-sm">
                <dl className="space-y-3">
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
                    <dt className="text-slate-600">Sudah Terima Dari</dt>
                    <dd className="font-semibold text-slate-900 sm:col-span-3">
                      : Bendahara Dana BOS {selectedSpj.sekolah.namaSekolah}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
                    <dt className="text-slate-600">Uang Sejumlah</dt>
                    <dd className="rounded bg-slate-100 px-3 py-1.5 font-semibold italic text-slate-900 sm:col-span-3">
                      {selectedSpj.terbilang}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-4">
                    <dt className="text-slate-600">Untuk Pembayaran</dt>
                    <dd className="text-slate-900 sm:col-span-3">
                      : {selectedSpj.uraianKegiatan} (Kegiatan {selectedSpj.kodeKegiatan})
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-3">
                  <div>
                    <span className="text-xs text-slate-500">Jumlah Bruto</span>
                    <p className="font-mono text-base font-bold tabular-nums text-slate-900">
                      {formatRupiah(selectedSpj.jumlahBruto)}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Potongan Pajak (PPN / PPh)</span>
                    <p className="font-mono text-sm font-medium tabular-nums text-slate-700">
                      {formatRupiah(
                        selectedSpj.ppn +
                          selectedSpj.pph21 +
                          selectedSpj.pph22 +
                          selectedSpj.pph23
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Dibayar Netto</span>
                    <p className="font-mono text-base font-bold tabular-nums text-teal-800">
                      {formatRupiah(selectedSpj.jumlahNetto)}
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-right text-xs text-slate-700">
                {selectedSpj.sekolah.kabupaten}, {formatTanggalIndonesia(selectedSpj.tanggalKuitansi)}
              </p>

              <div className="grid grid-cols-1 gap-6 pt-2 sm:grid-cols-3">
                {renderSignatureSlot(
                  'Mengetahui, Kepala Sekolah',
                  selectedSpj.sekolah.namaKepalaSekolah,
                  selectedSpj.sekolah.nipKepalaSekolah,
                  selectedSpj.signatures.kepalaSekolah
                )}
                {renderSignatureSlot(
                  'Lunas Dibayar, Bendahara BOS',
                  selectedSpj.sekolah.namaBendahara,
                  selectedSpj.sekolah.nipBendahara,
                  selectedSpj.signatures.bendahara
                )}
                {renderSignatureSlot(
                  'Yang Menerima,',
                  selectedSpj.penerima,
                  '-',
                  selectedSpj.signatures.penyedia
                )}
              </div>
            </div>
          )}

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
                  '-',
                  selectedSpj.signatures.penyedia
                )}
                {renderSignatureSlot(
                  'PIHAK KEDUA (Penerima),',
                  selectedSpj.sekolah.namaPengurusBarang,
                  selectedSpj.sekolah.nipPengurusBarang,
                  selectedSpj.signatures.bendahara
                )}
                {renderSignatureSlot(
                  'Mengetahui, Kepala Sekolah',
                  selectedSpj.sekolah.namaKepalaSekolah,
                  selectedSpj.sekolah.nipKepalaSekolah,
                  selectedSpj.signatures.kepalaSekolah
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
                      <th className="border border-slate-300 px-3 py-2 text-right">Harga Satuan</th>
                      <th className="border border-slate-300 px-3 py-2 text-right">Total</th>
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
                  selectedSpj.sekolah.nipKepalaSekolah,
                  selectedSpj.signatures.kepalaSekolah
                )}
                {renderSignatureSlot(
                  'Bendahara Dana BOS,',
                  selectedSpj.sekolah.namaBendahara,
                  selectedSpj.sekolah.nipBendahara,
                  selectedSpj.signatures.bendahara
                )}
              </div>
            </div>
          )}

          {/* QR TTE Footer Seal */}
          <footer className="mt-8 flex items-center gap-4 border-t border-slate-200 pt-4">
            {qrUrl && (
              <img
                src={qrUrl}
                alt="QR Code Verifikasi TTE"
                className="h-16 w-16 shrink-0 rounded border border-slate-200 p-0.5"
              />
            )}
            <div className="text-xs text-slate-600">
              <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-teal-700" />
                Segel Verifikasi Elektronik (TTE) SI-BOS
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                Sidik Dokumen: {selectedSpj.documentHash} · Kegiatan: {selectedSpj.kodeKegiatan} · Rekening:{' '}
                {selectedSpj.kodeRekening}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Dokumen dicetak otomatis dari Buku Kas Umum &amp; RAPBS terverifikasi.
              </p>
            </div>
          </footer>
        </article>
      </section>
    </div>
  );
};
