import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BkuCashSummary,
  BkuTransaction,
  RapbsItem,
  SchoolProfile,
} from '../types/bos';
import { formatRupiah, parseBkuAndRapbsText } from '../utils/bosLogic';
import { generateSampleBkuPdf, generateSampleRapbsPdf } from '../utils/pdfGenerator';

interface BkuRapbsImporterProps {
  onCommitImport: (payload: {
    transactions: BkuTransaction[];
    rapbsItems: RapbsItem[];
    schoolPatch?: Partial<SchoolProfile>;
    autoGenerateSpj: boolean;
    replaceExisting?: boolean;
  }) => Promise<void>;
  onNavigateSpj: () => void;
}

interface SelectedPdfFile {
  name: string;
  base64: string;
}

export const BkuRapbsImporter: React.FC<BkuRapbsImporterProps> = ({
  onCommitImport,
  onNavigateSpj,
}) => {
  const [rapbsFile, setRapbsFile] = useState<SelectedPdfFile | null>(null);
  const [bkuFile, setBkuFile] = useState<SelectedPdfFile | null>(null);
  const [groupByNoBukti, setGroupByNoBukti] = useState(true);

  const [pasteDocType, setPasteDocType] = useState<'bku' | 'rapbs'>('bku');
  const [rawPaste, setRawPaste] = useState<string>('');

  const [loadingMode, setLoadingMode] = useState<'bundle' | 'ai' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [schoolPatch, setSchoolPatch] = useState<Partial<SchoolProfile>>({});
  const [applySchoolPatch, setApplySchoolPatch] = useState(true);
  const [bkuSummary, setBkuSummary] = useState<BkuCashSummary | null>(null);

  const [parsedTxs, setParsedTxs] = useState<BkuTransaction[]>([]);
  const [parsedRapbs, setParsedRapbs] = useState<RapbsItem[]>([]);
  const [autoGenerateSpj, setAutoGenerateSpj] = useState(true);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [committing, setCommitting] = useState(false);
  const [commitMessage, setCommitMessage] = useState<string | null>(null);

  const readFileAsBase64 = (
    file: File,
    onLoaded: (selected: SelectedPdfFile) => void
  ) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const b64 = result.split(',')[1] || '';
      onLoaded({ name: file.name, base64: b64 });
    };
    reader.readAsDataURL(file);
  };

  const handlePdfSelect = (
    target: 'rapbs' | 'bku',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCommitMessage(null);
    readFileAsBase64(file, (selected) => {
      if (target === 'rapbs') {
        setRapbsFile(selected);
      } else {
        setBkuFile(selected);
      }
    });
  };

  const runExtraction = async (mode: 'bundle' | 'ai') => {
    setError(null);
    setWarnings([]);
    setCommitMessage(null);

    if (!rapbsFile?.base64 && !bkuFile?.base64) {
      setError('Unggah minimal satu file PDF (RAPBS Bulanan dan/atau BKU Bulanan).');
      return;
    }

    setLoadingMode(mode);
    try {
      const endpoint = mode === 'ai' ? '/api/pdf/extract-ai' : '/api/pdf/extract-bundle';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rapbsFileBase64: rapbsFile?.base64 || undefined,
          bkuFileBase64: bkuFile?.base64 || undefined,
          docType: rapbsFile && !bkuFile ? 'rapbs' : 'bku',
          groupByNoBukti,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal mengekstrak data dari file PDF.');
      }

      const nextPatch = (data.schoolPatch || {}) as Partial<SchoolProfile>;
      setSchoolPatch(nextPatch);
      setApplySchoolPatch(Object.keys(nextPatch).length > 0);
      setBkuSummary(data.bkuSummary || null);
      setParsedTxs(data.transactions || []);
      setParsedRapbs(data.rapbsItems || []);
      setWarnings(data.warnings || []);
      setReplaceExisting(Boolean(rapbsFile && bkuFile) || Object.keys(nextPatch).length > 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat membaca PDF.');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleParseText = () => {
    setError(null);
    setCommitMessage(null);
    setSchoolPatch({});
    setBkuSummary(null);
    if (!rawPaste.trim()) {
      setError('Tempel baris data BKU atau RAPBS terlebih dahulu.');
      return;
    }
    const res = parseBkuAndRapbsText(rawPaste, pasteDocType);
    setParsedTxs(res.transactions);
    setParsedRapbs(res.rapbsItems);
    setWarnings(res.warnings);
    setReplaceExisting(false);
  };

  const handlePenerimaChange = (txId: string, value: string) => {
    setParsedTxs((prev) =>
      prev.map((tx) => (tx.id === txId ? { ...tx, penerima: value } : tx))
    );
  };

  const handleCommit = async () => {
    if (parsedTxs.length === 0 && parsedRapbs.length === 0) return;
    setCommitting(true);
    setError(null);
    try {
      const hasPatch = applySchoolPatch && Object.keys(schoolPatch).length > 0;
      await onCommitImport({
        transactions: parsedTxs,
        rapbsItems: parsedRapbs,
        schoolPatch: hasPatch ? schoolPatch : undefined,
        autoGenerateSpj,
        replaceExisting,
      });
      setCommitMessage(
        `Berhasil menyimpan ${parsedTxs.length} transaksi BKU dan ${parsedRapbs.length} pos RAPBS${
          hasPatch ? ' serta memperbarui profil sekolah' : ''
        }${
          autoGenerateSpj && parsedTxs.length > 0
            ? ' beserta Paket SPJ (Kuitansi, BAST, Nota Pesanan) otomatis.'
            : '.'
        }`
      );
      setParsedTxs([]);
      setParsedRapbs([]);
      setSchoolPatch({});
      setBkuSummary(null);
      setRawPaste('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan hasil impor.');
    } finally {
      setCommitting(false);
    }
  };

  const hasSchoolPatch = Object.keys(schoolPatch).length > 0;
  const totalRapbsPagu = parsedRapbs.reduce((sum, r) => sum + r.jumlahPagu, 0);
  const totalBkuBruto = parsedTxs.reduce((sum, t) => sum + t.jumlahBruto, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Dual Simultaneous Upload PDF Panel */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Unggah Sekaligus: RAPBS &amp; BKU Bulanan (PDF)
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Unggah PDF Rincian Kertas Kerja Perbulan (RAPBS) dan Buku Kas Umum (BKU) Bulanan ARKAS bersamaan untuk ekstraksi identitas sekolah, pos anggaran, dan pembuatan SPJ otomatis.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Slot 1: RAPBS Bulanan */}
            <div className="relative flex flex-col justify-between rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 transition-colors hover:border-teal-600 hover:bg-teal-50/20">
              <label
                htmlFor="rapbs-pdf-input"
                className="flex cursor-pointer flex-col items-center justify-center py-3 text-center"
              >
                <FileText className="h-7 w-7 text-teal-700" />
                <span className="mt-2 text-xs font-semibold text-slate-900">
                  1. PDF RAPBS / RKAS Bulanan
                </span>
                <span className="mt-1 max-w-full truncate px-2 text-xs text-slate-600">
                  {rapbsFile ? rapbsFile.name : 'Pilih file Rincian Kertas Kerja (.pdf)'}
                </span>
                <input
                  id="rapbs-pdf-input"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => handlePdfSelect('rapbs', e)}
                  className="sr-only"
                />
              </label>
              {rapbsFile && (
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px] text-emerald-700">
                  <span className="font-medium">Siap diekstrak</span>
                  <button
                    type="button"
                    onClick={() => setRapbsFile(null)}
                    aria-label="Hapus file RAPBS"
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                </div>
              )}
            </div>

            {/* Slot 2: BKU Bulanan */}
            <div className="relative flex flex-col justify-between rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 transition-colors hover:border-teal-600 hover:bg-teal-50/20">
              <label
                htmlFor="bku-pdf-input"
                className="flex cursor-pointer flex-col items-center justify-center py-3 text-center"
              >
                <Upload className="h-7 w-7 text-slate-700" />
                <span className="mt-2 text-xs font-semibold text-slate-900">
                  2. PDF Buku Kas Umum (BKU) Bulanan
                </span>
                <span className="mt-1 max-w-full truncate px-2 text-xs text-slate-600">
                  {bkuFile ? bkuFile.name : 'Pilih file BKU Bulanan ARKAS (.pdf)'}
                </span>
                <input
                  id="bku-pdf-input"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => handlePdfSelect('bku', e)}
                  className="sr-only"
                />
              </label>
              {bkuFile && (
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px] text-emerald-700">
                  <span className="font-medium">Siap diekstrak</span>
                  <button
                    type="button"
                    onClick={() => setBkuFile(null)}
                    aria-label="Hapus file BKU"
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={groupByNoBukti}
                onChange={(e) => setGroupByNoBukti(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Gabungkan item dengan No. Bukti (BPU) sama menjadi 1 paket SPJ
            </label>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={generateSampleRapbsPdf}
                className="inline-flex items-center gap-1 text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Contoh PDF RAPBS
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={generateSampleBkuPdf}
                className="inline-flex items-center gap-1 text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Contoh PDF BKU
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => runExtraction('bundle')}
              disabled={loadingMode !== null}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap transition-colors"
            >
              <FileUp className="h-4 w-4" />
              {loadingMode === 'bundle'
                ? 'Mengekstrak RAPBS & BKU...'
                : 'Ekstrak RAPBS & BKU Sekaligus'}
            </button>
            <button
              type="button"
              onClick={() => runExtraction('ai')}
              disabled={loadingMode !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap transition-colors"
            >
              <Sparkles className="h-4 w-4 text-teal-700" />
              {loadingMode === 'ai' ? 'Memproses via Gemini...' : 'Ekstrak Cerdas AI (PDF Scan)'}
            </button>
          </div>
        </section>

        {/* Quick Text / ARKAS Copy-Paste Fallback */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-teal-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Impor Cepat Teks ARKAS
              </h2>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setPasteDocType('bku')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  pasteDocType === 'bku'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                BKU
              </button>
              <button
                type="button"
                onClick={() => setPasteDocType('rapbs')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  pasteDocType === 'rapbs'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                RAPBS
              </button>
            </div>
          </div>

          <p className="mt-1 text-xs text-slate-500">
            Salin baris tabel dengan pemisah tanda <code className="font-mono">|</code> atau spasi.
          </p>

          <textarea
            rows={7}
            value={rawPaste}
            onChange={(e) => setRawPaste(e.target.value)}
            placeholder={
              pasteDocType === 'bku'
                ? '16-03-2026 | BKU-008 | 03.03.01 | 5.1.02.01.0001 | Pengadaan Modul Belajar | CV Media Edukasi | Rp 3.250.000'
                : '05.08.02 | 5.1.02.03.0002 | Pengecatan Ruang Kelas | Belanja Cat & Kuas | Rp 5.400.000'
            }
            className="mt-3 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                setRawPaste(
                  pasteDocType === 'bku'
                    ? '16-03-2026 | BKU-008 | 03.03.01 | 5.1.02.01.0001 | Pengadaan Modul Belajar & LKS Semester Genap | CV Media Edukasi | Rp 3.330.000\n19-03-2026 | BKU-009 | 06.07.01 | 5.1.02.02.0005 | Pembayaran Jasa Internet Sekolah Bulan Maret | PT Telkom Indonesia | Rp 1.250.000'
                    : '07.12.01 | 5.1.02.04.0001 | Lomba Kompetensi Siswa | Pengadaan Perlengkapan Lomba | Rp 6.500.000'
                )
              }
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              Isi Contoh Baris
            </button>
            <button
              type="button"
              onClick={handleParseText}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap transition-colors"
            >
              Analisis Teks
            </button>
          </div>
        </section>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      {warnings.map((w, i) => (
        <div
          key={i}
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          {w}
        </div>
      ))}

      {commitMessage && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <span>{commitMessage}</span>
          </div>
          <button
            type="button"
            onClick={onNavigateSpj}
            className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap transition-colors"
          >
            Buka Dokumen SPJ
          </button>
        </div>
      )}

      {/* Preview Extracted Results */}
      {(parsedTxs.length > 0 || parsedRapbs.length > 0 || hasSchoolPatch) && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Pratinjau Hasil Ekstraksi ({parsedTxs.length} Transaksi BKU · {parsedRapbs.length} Pos RAPBS)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Total Belanja BKU: <span className="font-mono font-semibold text-slate-800 tabular-nums">{formatRupiah(totalBkuBruto)}</span> · Total Pagu RAPBS: <span className="font-mono font-semibold text-slate-800 tabular-nums">{formatRupiah(totalRapbsPagu)}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
                {parsedTxs.length > 0 && (
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={autoGenerateSpj}
                      onChange={(e) => setAutoGenerateSpj(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    Otomatis buat Kuitansi, BAST &amp; Nota Pesanan
                  </label>
                )}
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  Gantikan data sebelumnya dengan unggahan ini
                </label>
              </div>
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing || (parsedTxs.length === 0 && parsedRapbs.length === 0)}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap transition-colors"
              >
                {committing ? 'Menyimpan...' : 'Simpan & Terapkan ke Aplikasi'}
              </button>
            </div>
          </div>

          {/* Detected School Metadata Card */}
          {hasSchoolPatch && (
            <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-teal-700" />
                  <h4 className="text-xs font-semibold text-slate-900">
                    Identitas Sekolah &amp; Penandatangan Terdeteksi dari PDF
                  </h4>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={applySchoolPatch}
                    onChange={(e) => setApplySchoolPatch(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  Perbarui identitas sekolah &amp; penandatangan dari PDF
                </label>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
                <div>
                  <span className="block text-[11px] text-slate-500">Nama Sekolah</span>
                  <span className="font-semibold text-slate-900">
                    {schoolPatch.namaSekolah || '-'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">NPSN</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {schoolPatch.npsn || '-'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Kepala Sekolah</span>
                  <span className="font-medium text-slate-900">
                    {schoolPatch.namaKepalaSekolah || '-'}
                  </span>
                  {schoolPatch.nipKepalaSekolah && (
                    <span className="block font-mono text-[11px] text-slate-500">
                      NIP {schoolPatch.nipKepalaSekolah}
                    </span>
                  )}
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Bendahara BOS</span>
                  <span className="font-medium text-slate-900">
                    {schoolPatch.namaBendahara || '-'}
                  </span>
                  {schoolPatch.nipBendahara && (
                    <span className="block font-mono text-[11px] text-slate-500">
                      NIP {schoolPatch.nipBendahara}
                    </span>
                  )}
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Pagu Penerimaan BOSP</span>
                  <span className="font-mono font-semibold text-teal-800 tabular-nums">
                    {schoolPatch.paguTotalBos ? formatRupiah(schoolPatch.paguTotalBos) : '-'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* BKU Cash Summary Strip */}
          {bkuSummary && (
            <div className="border-b border-slate-200 bg-white px-6 py-3">
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
                <div>
                  <span className="block text-[11px] text-slate-500">Periode BKU</span>
                  <span className="font-semibold text-slate-900">
                    {[bkuSummary.bulan, bkuSummary.tahun].filter(Boolean).join(' ') || 'Bulanan'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Saldo Awal</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {bkuSummary.saldoAwal !== undefined ? formatRupiah(bkuSummary.saldoAwal) : '-'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Total Penerimaan</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {bkuSummary.totalPenerimaan !== undefined
                      ? formatRupiah(bkuSummary.totalPenerimaan)
                      : '-'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Total Pengeluaran BKU</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {bkuSummary.totalPengeluaran !== undefined
                      ? formatRupiah(bkuSummary.totalPengeluaran)
                      : '-'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">Saldo Akhir</span>
                  <span className="font-mono font-semibold text-teal-800 tabular-nums">
                    {bkuSummary.saldoAkhir !== undefined
                      ? formatRupiah(bkuSummary.saldoAkhir)
                      : '-'}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Baris pergeseran kas/tarik tunai bank serta {bkuSummary.taxEntriesCount} catatan pajak otomatis difilter dari daftar SPJ belanja.
              </p>
            </div>
          )}

          {/* BKU Transactions Preview Table */}
          {parsedTxs.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tanggal</th>
                    <th className="px-4 py-3 font-semibold">No. Bukti</th>
                    <th className="px-4 py-3 font-semibold">Kode Rekening</th>
                    <th className="px-4 py-3 font-semibold">Uraian Belanja</th>
                    <th className="px-4 py-3 font-semibold">Penerima / Rekanan (Dapat Diubah)</th>
                    <th className="px-4 py-3 text-right font-semibold">Bruto</th>
                    <th className="px-4 py-3 text-right font-semibold">Netto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedTxs.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {tx.tanggal}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        <span>{tx.noBukti}</span>
                        {tx.items.length > 1 && (
                          <span className="block font-sans text-[11px] font-normal text-slate-500">
                            {tx.items.length} item
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                        {tx.kodeRekening}
                      </td>
                      <td className="px-4 py-3 text-slate-900">{tx.uraian}</td>
                      <td className="px-4 py-2">
                        <input
                          type="text"
                          value={tx.penerima}
                          onChange={(e) => handlePenerimaChange(tx.id, e.target.value)}
                          aria-label={`Penerima untuk ${tx.noBukti}`}
                          className="w-44 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatRupiah(tx.jumlahBruto)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-teal-800 whitespace-nowrap">
                        {formatRupiah(tx.jumlahNetto)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* RAPBS Items Preview Table */}
          {parsedRapbs.length > 0 && (
            <div className="overflow-x-auto border-t border-slate-200">
              <div className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700">
                Daftar Pos Rencana Anggaran Bulanan (RAPBS · {parsedRapbs.length} item)
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Kode Kegiatan</th>
                    <th className="px-4 py-3 font-semibold">Kode Rekening</th>
                    <th className="px-4 py-3 font-semibold">Nama Kegiatan &amp; Uraian</th>
                    <th className="px-4 py-3 text-right font-semibold">Volume</th>
                    <th className="px-4 py-3 text-right font-semibold">Pagu Anggaran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedRapbs.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                        {r.kodeKegiatan}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                        {r.kodeRekening}
                      </td>
                      <td className="px-4 py-3 text-slate-900">
                        {r.namaKegiatan} · <span className="text-slate-500">{r.uraian}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {r.volume} {r.satuan}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatRupiah(r.jumlahPagu)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50">
                  <tr>
                    <td colSpan={4} className="px-4 py-2.5 text-right text-xs font-semibold text-slate-700">
                      Total Belanja RAPBS
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {formatRupiah(totalRapbsPagu)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
