import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { BkuTransaction, RapbsItem } from '../types/bos';
import { formatRupiah, parseBkuAndRapbsText } from '../utils/bosLogic';
import { generateSampleBkuPdf, generateSampleRapbsPdf } from '../utils/pdfGenerator';

interface BkuRapbsImporterProps {
  onCommitImport: (payload: {
    transactions: BkuTransaction[];
    rapbsItems: RapbsItem[];
    autoGenerateSpj: boolean;
  }) => Promise<void>;
  onNavigateSpj: () => void;
}

export const BkuRapbsImporter: React.FC<BkuRapbsImporterProps> = ({
  onCommitImport,
  onNavigateSpj,
}) => {
  const [docType, setDocType] = useState<'bku' | 'rapbs'>('bku');
  const [fileName, setFileName] = useState<string>('');
  const [fileBase64, setFileBase64] = useState<string>('');
  const [rawPaste, setRawPaste] = useState<string>('');
  const [loadingMode, setLoadingMode] = useState<'local' | 'ai' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [parsedTxs, setParsedTxs] = useState<BkuTransaction[]>([]);
  const [parsedRapbs, setParsedRapbs] = useState<RapbsItem[]>([]);
  const [autoGenerateSpj, setAutoGenerateSpj] = useState(true);
  const [committing, setCommitting] = useState(false);
  const [commitMessage, setCommitMessage] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCommitMessage(null);
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const b64 = result.split(',')[1] || '';
      setFileBase64(b64);
    };
    reader.readAsDataURL(file);
  };

  const runExtraction = async (mode: 'local' | 'ai') => {
    setError(null);
    setWarnings([]);
    setCommitMessage(null);

    if (!fileBase64) {
      setError('Pilih file PDF Buku Kas Umum (BKU) atau RAPBS terlebih dahulu.');
      return;
    }

    setLoadingMode(mode);
    try {
      const endpoint = mode === 'ai' ? '/api/pdf/extract-ai' : '/api/pdf/extract-local';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName, fileBase64, docType }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Gagal mengekstrak data dari file PDF.');
      }

      setParsedTxs(data.transactions || []);
      setParsedRapbs(data.rapbsItems || []);
      setWarnings(data.warnings || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat membaca PDF.');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleParseText = () => {
    setError(null);
    setCommitMessage(null);
    if (!rawPaste.trim()) {
      setError('Tempel baris data BKU atau RAPBS terlebih dahulu.');
      return;
    }
    const res = parseBkuAndRapbsText(rawPaste, docType);
    setParsedTxs(res.transactions);
    setParsedRapbs(res.rapbsItems);
    setWarnings(res.warnings);
  };

  const handleCommit = async () => {
    if (parsedTxs.length === 0 && parsedRapbs.length === 0) return;
    setCommitting(true);
    setError(null);
    try {
      await onCommitImport({
        transactions: parsedTxs,
        rapbsItems: parsedRapbs,
        autoGenerateSpj,
      });
      setCommitMessage(
        `Berhasil menyimpan ${parsedTxs.length} transaksi BKU dan ${parsedRapbs.length} item RAPBS${
          autoGenerateSpj && parsedTxs.length > 0
            ? ' serta membuat Paket SPJ (Kuitansi, BAST, Nota Pesanan) otomatis.'
            : '.'
        }`
      );
      setParsedTxs([]);
      setParsedRapbs([]);
      setRawPaste('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan hasil impor.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Upload PDF Panel */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Impor Otomatis dari PDF BKU &amp; RAPBS
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Unggah ekspor PDF dari ARKAS / Buku Kas Umum atau RAPBS untuk mengisi data transaksi dan membentuk SPJ secara otomatis.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setDocType('bku')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  docType === 'bku'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Buku Kas Umum (BKU)
              </button>
              <button
                type="button"
                onClick={() => setDocType('rapbs')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  docType === 'rapbs'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                RAPBS / RKAS
              </button>
            </div>
          </div>

          <div className="mt-5">
            <label
              htmlFor="pdf-upload-input"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition-colors hover:border-teal-600 hover:bg-teal-50/30"
            >
              <Upload className="h-8 w-8 text-slate-400" />
              <span className="mt-2.5 text-sm font-medium text-slate-800">
                {fileName ? `File siap diproses: ${fileName}` : 'Pilih file PDF BKU atau RAPBS'}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Format PDF (maksimal 20 MB) · Mendukung ekspor digital maupun dokumen scan
              </span>
              <input
                id="pdf-upload-input"
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => runExtraction('local')}
                disabled={loadingMode !== null}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap transition-colors"
              >
                <FileUp className="h-4 w-4" />
                {loadingMode === 'local' ? 'Membaca PDF...' : 'Ekstrak PDF Lokal'}
              </button>
              <button
                type="button"
                onClick={() => runExtraction('ai')}
                disabled={loadingMode !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60 whitespace-nowrap transition-colors"
              >
                <Sparkles className="h-4 w-4" />
                {loadingMode === 'ai' ? 'Memproses via Gemini...' : 'Ekstrak Cerdas AI (PDF Scan)'}
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={generateSampleBkuPdf}
                className="inline-flex items-center gap-1 text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900"
              >
                <Download className="h-3.5 w-3.5" />
                Contoh PDF BKU
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={generateSampleRapbsPdf}
                className="inline-flex items-center gap-1 text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900"
              >
                <Download className="h-3.5 w-3.5" />
                Contoh PDF RAPBS
              </button>
            </div>
          </div>
        </section>

        {/* Quick Text / ARKAS Copy-Paste Fallback */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Impor Cepat Baris BKU / RAPBS
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Salin baris tabel dari aplikasi ARKAS / Excel dengan pemisah tanda <code className="font-mono">|</code> atau spasi.
          </p>

          <textarea
            rows={6}
            value={rawPaste}
            onChange={(e) => setRawPaste(e.target.value)}
            placeholder={
              docType === 'bku'
                ? '16-03-2026 | BKU-008 | 03.03.01 | 5.1.02.01.0001 | Pengadaan Modul Belajar Siswa | CV Media Edukasi | Rp 3.250.000'
                : '05.08.02 | 5.1.02.03.0002 | Pengecatan Ruang Kelas | Belanja Cat & Kuas | Rp 5.400.000'
            }
            className="mt-3 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                setRawPaste(
                  docType === 'bku'
                    ? '16-03-2026 | BKU-008 | 03.03.01 | 5.1.02.01.0001 | Pengadaan Modul Belajar & LKS Semester Genap | CV Media Edukasi | Rp 3.330.000\n19-03-2026 | BKU-009 | 06.07.01 | 5.1.02.02.0005 | Pembayaran Jasa Internet Sekolah Bulan Maret | PT Telkom Indonesia | Rp 1.250.000'
                    : '07.12.01 | 5.1.02.04.0001 | Lomba Kompetensi Siswa | Pengadaan Perlengkapan Lomba | Rp 6.500.000'
                )
              }
              className="text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              Isi Contoh Baris
            </button>
            <button
              type="button"
              onClick={handleParseText}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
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
            className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
          >
            Buka Dokumen SPJ
          </button>
        </div>
      )}

      {/* Preview Extracted Results */}
      {(parsedTxs.length > 0 || parsedRapbs.length > 0) && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Pratinjau Hasil Ekstraksi ({parsedTxs.length} Transaksi BKU · {parsedRapbs.length} Pos RAPBS)
              </h3>
              <p className="text-xs text-slate-500">
                Periksa data di bawah sebelum disimpan ke Buku Kas Umum dan dibuatkan Paket SPJ PDF.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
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
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
              >
                {committing ? 'Menyimpan...' : 'Simpan & Terapkan ke Aplikasi'}
              </button>
            </div>
          </div>

          {parsedTxs.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tanggal</th>
                    <th className="px-4 py-3 font-semibold">No. Bukti</th>
                    <th className="px-4 py-3 font-semibold">Kode Rekening</th>
                    <th className="px-4 py-3 font-semibold">Uraian Belanja</th>
                    <th className="px-4 py-3 font-semibold">Penerima / Rekanan</th>
                    <th className="px-4 py-3 text-right font-semibold">Bruto</th>
                    <th className="px-4 py-3 text-right font-semibold">Netto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedTxs.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                        {tx.tanggal}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                        {tx.noBukti}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{tx.kodeRekening}</td>
                      <td className="px-4 py-3 text-slate-900">{tx.uraian}</td>
                      <td className="px-4 py-3 text-slate-700">{tx.penerima}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatRupiah(tx.jumlahBruto)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-teal-800">
                        {formatRupiah(tx.jumlahNetto)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {parsedRapbs.length > 0 && (
            <div className="overflow-x-auto border-t border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Kode Kegiatan</th>
                    <th className="px-4 py-3 font-semibold">Kode Rekening</th>
                    <th className="px-4 py-3 font-semibold">Nama Kegiatan &amp; Uraian</th>
                    <th className="px-4 py-3 text-right font-semibold">Pagu Anggaran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedRapbs.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-mono text-slate-700">{r.kodeKegiatan}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{r.kodeRekening}</td>
                      <td className="px-4 py-3 text-slate-900">
                        {r.namaKegiatan} · <span className="text-slate-500">{r.uraian}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatRupiah(r.jumlahPagu)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
