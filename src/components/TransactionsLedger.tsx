import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wand2,
  X,
  AlertTriangle,
} from 'lucide-react';
import type {
  BkuTransaction,
  JenisBelanja,
  RapbsItem,
  SpjDocumentPackage,
  SpjStatus,
} from '../types/bos';
import {
  calculateBosTaxes,
  formatRupiah,
  formatTanggalIndonesia,
  generateDocumentNumbers,
  shiftIsoDate,
  type TransactionUpdateInput,
} from '../utils/bosLogic';

interface TransactionsLedgerProps {
  transactions: BkuTransaction[];
  spjPackages: SpjDocumentPackage[];
  rapbs: RapbsItem[];
  onCreateTransaction: (payload: {
    tanggal: string;
    noBukti: string;
    kodeKegiatan: string;
    kodeRekening: string;
    uraian: string;
    penerima: string;
    alamatPenerima: string;
    npwpPenerima: string;
    jumlahBruto: number;
    jenisBelanja: JenisBelanja;
    autoCreateSpj: boolean;
    nomorNotaPesanan?: string;
    tanggalNotaPesanan?: string;
    nomorBast?: string;
    tanggalBast?: string;
    tanggalLunasBayar?: string;
  }) => Promise<void>;
  onUpdateTransaction: (
    transactionId: string,
    payload: TransactionUpdateInput
  ) => Promise<void>;
  onDeleteTransaction: (transactionId: string) => Promise<void>;
  onClearAllData: (includeRapbs: boolean) => Promise<void>;
  onGenerateSpj: (transactionId: string) => Promise<void>;
  onGenerateAllSpj: () => Promise<void>;
  onOpenSpjDocument: (spjId: string) => void;
}

type FilterTab = 'all' | 'no_spj' | SpjStatus;

export const TransactionsLedger: React.FC<TransactionsLedgerProps> = ({
  transactions,
  spjPackages,
  rapbs,
  onCreateTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onClearAllData,
  onGenerateSpj,
  onGenerateAllSpj,
  onOpenSpjDocument,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingTx, setEditingTx] = useState<BkuTransaction | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [batchGenerating, setBatchGenerating] = useState(false);

  // Delete confirmation modal state
  const [deleteConfirm, setDeleteConfirm] = useState<
    { mode: 'single'; tx: BkuTransaction } | { mode: 'all' } | null
  >(null);
  const [clearIncludeRapbs, setClearIncludeRapbs] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Transaction form state (shared for Create & Edit)
  const [tanggal, setTanggal] = useState('2026-03-20');
  const [tanggalLunasBayar, setTanggalLunasBayar] = useState('2026-03-20');
  const [noBukti, setNoBukti] = useState('');
  const [nomorNotaPesanan, setNomorNotaPesanan] = useState('');
  const [tanggalNotaPesanan, setTanggalNotaPesanan] = useState('');
  const [nomorBast, setNomorBast] = useState('');
  const [tanggalBast, setTanggalBast] = useState('');
  const [kodeKegiatan, setKodeKegiatan] = useState(rapbs[0]?.kodeKegiatan || '03.03.01');
  const [kodeRekening, setKodeRekening] = useState(rapbs[0]?.kodeRekening || '5.1.02.01.0001');
  const [uraian, setUraian] = useState('');
  const [penerima, setPenerima] = useState('');
  const [alamatPenerima, setAlamatPenerima] = useState('');
  const [npwpPenerima, setNpwpPenerima] = useState('');
  const [jumlahBruto, setJumlahBruto] = useState('');
  const [jenisBelanja, setJenisBelanja] = useState<JenisBelanja>('barang');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const spjByTx = useMemo(() => {
    const map = new Map<string, SpjDocumentPackage>();
    for (const s of spjPackages) {
      map.set(s.transactionId, s);
    }
    return map;
  }, [spjPackages]);

  const openCreateModal = () => {
    const defaultDate = '2026-03-20';
    setEditingTx(null);
    setFormError(null);
    setTanggal(defaultDate);
    setTanggalLunasBayar(defaultDate);
    setNoBukti('');
    setNomorNotaPesanan('');
    setTanggalNotaPesanan(shiftIsoDate(defaultDate, -3));
    setNomorBast('');
    setTanggalBast(shiftIsoDate(defaultDate, -1));
    setKodeKegiatan(rapbs[0]?.kodeKegiatan || '03.03.01');
    setKodeRekening(rapbs[0]?.kodeRekening || '5.1.02.01.0001');
    setUraian('');
    setPenerima('');
    setAlamatPenerima('');
    setNpwpPenerima('');
    setJumlahBruto('');
    setJenisBelanja('barang');
    setShowModal(true);
  };

  const openEditModal = (tx: BkuTransaction) => {
    const linkedSpj = spjByTx.get(tx.id);
    const fallbackNums = generateDocumentNumbers(tx.noBukti, tx.tanggal, 1);

    setEditingTx(tx);
    setFormError(null);
    setTanggal(tx.tanggal);
    setTanggalLunasBayar(
      linkedSpj?.tanggalLunasBayar || tx.tanggalLunasBayar || tx.tanggal
    );
    setNoBukti(tx.noBukti);
    setNomorNotaPesanan(
      linkedSpj?.nomorNotaPesanan ||
        tx.nomorNotaPesanan ||
        fallbackNums.nomorNotaPesanan
    );
    setTanggalNotaPesanan(
      linkedSpj?.tanggalNotaPesanan ||
        tx.tanggalNotaPesanan ||
        shiftIsoDate(tx.tanggal, -3)
    );
    setNomorBast(
      linkedSpj?.nomorBast || tx.nomorBast || fallbackNums.nomorBast
    );
    setTanggalBast(
      linkedSpj?.tanggalBast || tx.tanggalBast || shiftIsoDate(tx.tanggal, -1)
    );
    setKodeKegiatan(tx.kodeKegiatan);
    setKodeRekening(tx.kodeRekening);
    setUraian(tx.uraian);
    setPenerima(tx.penerima);
    setAlamatPenerima(tx.alamatPenerima || '');
    setNpwpPenerima(tx.npwpPenerima && tx.npwpPenerima !== '-' ? tx.npwpPenerima : '');
    setJumlahBruto(String(tx.jumlahBruto));
    setJenisBelanja(tx.jenisBelanja);
    setShowModal(true);
  };

  const ungeneratedCount = transactions.filter((t) => !spjByTx.has(t.id)).length;

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      const spj = spjByTx.get(tx.id);
      if (filter === 'no_spj' && spj) return false;
      if (
        filter !== 'all' &&
        filter !== 'no_spj' &&
        (!spj || spj.status !== filter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        tx.noBukti.toLowerCase().includes(q) ||
        tx.uraian.toLowerCase().includes(q) ||
        tx.penerima.toLowerCase().includes(q) ||
        tx.kodeRekening.toLowerCase().includes(q)
      );
    });
  }, [transactions, spjByTx, filter, search]);

  const liveTaxPreview = calculateBosTaxes(
    Number(jumlahBruto) || 0,
    jenisBelanja,
    Boolean(npwpPenerima.trim() && npwpPenerima.trim() !== '-'),
    true
  );

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const brutoNum = Number(jumlahBruto);
    if (!uraian.trim() || !penerima.trim() || !Number.isFinite(brutoNum) || brutoNum <= 0) {
      setFormError('Uraian belanja, nama penerima/rekanan, dan nominal bruto wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingTx) {
        await onUpdateTransaction(editingTx.id, {
          tanggal,
          tanggalLunasBayar: tanggalLunasBayar.trim() || tanggal,
          noBukti: noBukti.trim() || editingTx.noBukti,
          nomorNotaPesanan: nomorNotaPesanan.trim() || undefined,
          tanggalNotaPesanan: tanggalNotaPesanan.trim() || undefined,
          nomorBast: nomorBast.trim() || undefined,
          tanggalBast: tanggalBast.trim() || undefined,
          kodeKegiatan: kodeKegiatan.trim() || editingTx.kodeKegiatan,
          kodeRekening: kodeRekening.trim() || editingTx.kodeRekening,
          uraian: uraian.trim(),
          penerima: penerima.trim(),
          alamatPenerima: alamatPenerima.trim() || 'Alamat Mitra Terdaftar',
          npwpPenerima: npwpPenerima.trim() || '-',
          jumlahBruto: brutoNum,
          jenisBelanja,
        });
      } else {
        await onCreateTransaction({
          tanggal,
          tanggalLunasBayar: tanggalLunasBayar.trim() || tanggal,
          noBukti: noBukti.trim() || `BKU-${String(transactions.length + 1).padStart(3, '0')}`,
          nomorNotaPesanan: nomorNotaPesanan.trim() || undefined,
          tanggalNotaPesanan: tanggalNotaPesanan.trim() || undefined,
          nomorBast: nomorBast.trim() || undefined,
          tanggalBast: tanggalBast.trim() || undefined,
          kodeKegiatan,
          kodeRekening,
          uraian: uraian.trim(),
          penerima: penerima.trim(),
          alamatPenerima: alamatPenerima.trim() || 'Alamat Mitra Terdaftar',
          npwpPenerima: npwpPenerima.trim() || '-',
          jumlahBruto: brutoNum,
          jenisBelanja,
          autoCreateSpj: true,
        });
      }
      setShowModal(false);
      setEditingTx(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      if (deleteConfirm.mode === 'single') {
        await onDeleteTransaction(deleteConfirm.tx.id);
      } else {
        await onClearAllData(clearIncludeRapbs);
      }
      setDeleteConfirm(null);
      setClearIncludeRapbs(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari no. bukti, uraian, atau rekanan..."
              aria-label="Cari transaksi BKU"
              className="w-72 rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'no_spj', label: 'Belum SPJ' },
                { id: 'draft', label: 'Draf' },
                { id: 'menunggu_verifikasi', label: 'Menunggu' },
                { id: 'terverifikasi', label: 'Terverifikasi' },
                { id: 'perlu_revisi', label: 'Revisi' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ungeneratedCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                setBatchGenerating(true);
                try {
                  await onGenerateAllSpj();
                } finally {
                  setBatchGenerating(false);
                }
              }}
              disabled={batchGenerating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap transition-colors"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {batchGenerating
                ? 'Membuat SPJ...'
                : `Buat Semua SPJ (${ungeneratedCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setClearIncludeRapbs(false);
              setDeleteConfirm({ mode: 'all' });
            }}
            disabled={transactions.length === 0 && rapbs.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus Semua Data
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap transition-colors"
          >
            <Plus className="h-4 w-4" />
            Catat Belanja BKU
          </button>
        </div>
      </div>

      {/* Ledger Data Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Tanggal / Bukti</th>
                <th className="px-4 py-3 font-semibold">Uraian &amp; Rekanan</th>
                <th className="px-4 py-3 text-right font-semibold">Bruto</th>
                <th className="px-4 py-3 text-right font-semibold">Pajak</th>
                <th className="px-4 py-3 text-right font-semibold">Netto</th>
                <th className="px-4 py-3 font-semibold">Status SPJ</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500">
                    Tidak ada transaksi BKU yang sesuai filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => {
                  const spj = spjByTx.get(tx.id);
                  const totalTax = tx.ppn + tx.pph21 + tx.pph22 + tx.pph23;
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900">{tx.noBukti}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatTanggalIndonesia(tx.tanggal)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-medium text-slate-900">{tx.uraian}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {tx.penerima} ·{' '}
                          <span className="font-mono">{tx.kodeRekening}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatRupiah(tx.jumlahBruto)}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatRupiah(totalTax)}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono font-medium tabular-nums text-teal-800 whitespace-nowrap">
                        {formatRupiah(tx.jumlahNetto)}
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        {!spj ? (
                          <span className="text-slate-400">Belum dibuat SPJ</span>
                        ) : spj.status === 'terverifikasi' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Terverifikasi
                          </span>
                        ) : spj.status === 'menunggu_verifikasi' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            Menunggu Verifikasi
                          </span>
                        ) : spj.status === 'perlu_revisi' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Perlu Revisi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                            <FileText className="h-3.5 w-3.5" />
                            Draf SPJ
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(tx)}
                            aria-label={`Edit transaksi ${tx.noBukti}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteConfirm({ mode: 'single', tx });
                            }}
                            aria-label={`Hapus transaksi ${tx.noBukti}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                          {!spj ? (
                            <button
                              type="button"
                              onClick={async () => {
                                setGeneratingId(tx.id);
                                try {
                                  await onGenerateSpj(tx.id);
                                } finally {
                                  setGeneratingId(null);
                                }
                              }}
                              disabled={generatingId === tx.id}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              {generatingId === tx.id ? 'Membuat...' : 'Buat Paket SPJ'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenSpjDocument(spj.id)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                            >
                              Buka SPJ &amp; PDF
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit BKU Transaction Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bku-modal-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 id="bku-modal-title" className="text-base font-semibold text-slate-900">
                  {editingTx
                    ? `Edit Transaksi BKU (${editingTx.noBukti})`
                    : 'Catat Pengeluaran BKU & Buat SPJ Otomatis'}
                </h2>
                <p className="text-xs text-slate-500">
                  {editingTx
                    ? 'Perubahan otomatis memperbarui pajak BOS serta nomor & tanggal pada Kuitansi, BAST, dan Nota Pesanan.'
                    : 'Menghasilkan Kuitansi, BAST, dan Nota Pesanan beserta perhitungan pajak BOS otomatis.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  setEditingTx(null);
                }}
                aria-label="Tutup form belanja"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4 overflow-y-auto p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="tx-tanggal" className="mb-1 block text-xs font-medium text-slate-700">
                    Tanggal Transaksi
                  </label>
                  <input
                    id="tx-tanggal"
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tx-tanggal-lunas" className="mb-1 block text-xs font-medium text-slate-700">
                    Tanggal Lunas Bayar
                  </label>
                  <input
                    id="tx-tanggal-lunas"
                    type="date"
                    value={tanggalLunasBayar}
                    onChange={(e) => setTanggalLunasBayar(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tx-bukti" className="mb-1 block text-xs font-medium text-slate-700">
                    No. Bukti BKU
                  </label>
                  <input
                    id="tx-bukti"
                    type="text"
                    value={noBukti}
                    onChange={(e) => setNoBukti(e.target.value)}
                    placeholder={`BKU-${String(transactions.length + 1).padStart(3, '0')}`}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Penomoran &amp; Tanggal Dokumen SPJ (Nota Pesanan &amp; BAST)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="tx-nomor-nota" className="mb-1 block text-xs font-medium text-slate-700">
                      Nomor Nota Pesanan
                    </label>
                    <input
                      id="tx-nomor-nota"
                      type="text"
                      value={nomorNotaPesanan}
                      onChange={(e) => setNomorNotaPesanan(e.target.value)}
                      placeholder="Otomatis (NP/001/BOS/...)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="tx-tanggal-nota" className="mb-1 block text-xs font-medium text-slate-700">
                      Tanggal Nota Pesanan
                    </label>
                    <input
                      id="tx-tanggal-nota"
                      type="date"
                      value={tanggalNotaPesanan}
                      onChange={(e) => setTanggalNotaPesanan(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="tx-nomor-bast" className="mb-1 block text-xs font-medium text-slate-700">
                      Nomor BAST
                    </label>
                    <input
                      id="tx-nomor-bast"
                      type="text"
                      value={nomorBast}
                      onChange={(e) => setNomorBast(e.target.value)}
                      placeholder="Otomatis (BAST/001/BOS/...)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="tx-tanggal-bast" className="mb-1 block text-xs font-medium text-slate-700">
                      Tanggal BAST
                    </label>
                    <input
                      id="tx-tanggal-bast"
                      type="date"
                      value={tanggalBast}
                      onChange={(e) => setTanggalBast(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="tx-jenis" className="mb-1 block text-xs font-medium text-slate-700">
                  Jenis Belanja
                </label>
                <select
                  id="tx-jenis"
                  value={jenisBelanja}
                  onChange={(e) => setJenisBelanja(e.target.value as JenisBelanja)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  <option value="barang">Belanja Barang / Habis Pakai</option>
                  <option value="modal">Belanja Modal / Peralatan</option>
                  <option value="jasa">Belanja Jasa / Servis</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-kegiatan" className="mb-1 block text-xs font-medium text-slate-700">
                    Kode Kegiatan
                  </label>
                  <input
                    id="tx-kegiatan"
                    type="text"
                    value={kodeKegiatan}
                    onChange={(e) => setKodeKegiatan(e.target.value)}
                    placeholder="03.03.01"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tx-rekening" className="mb-1 block text-xs font-medium text-slate-700">
                    Kode Rekening
                  </label>
                  <input
                    id="tx-rekening"
                    type="text"
                    value={kodeRekening}
                    onChange={(e) => setKodeRekening(e.target.value)}
                    placeholder="5.1.02.01.0001"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              {rapbs.length > 0 && (
                <div>
                  <label htmlFor="tx-rapbs" className="mb-1 block text-xs font-medium text-slate-700">
                    Pilih Cepat dari Pos RAPBS (Opsional)
                  </label>
                  <select
                    id="tx-rapbs"
                    value={
                      rapbs.some(
                        (r) => r.kodeKegiatan === kodeKegiatan && r.kodeRekening === kodeRekening
                      )
                        ? `${kodeKegiatan}|${kodeRekening}`
                        : ''
                    }
                    onChange={(e) => {
                      if (!e.target.value) return;
                      const [keg, rek] = e.target.value.split('|');
                      setKodeKegiatan(keg);
                      setKodeRekening(rek);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="">— Pertahankan kode saat ini ({kodeKegiatan} · {kodeRekening}) —</option>
                    {rapbs.map((r) => (
                      <option key={r.id} value={`${r.kodeKegiatan}|${r.kodeRekening}`}>
                        {r.kodeKegiatan} · {r.kodeRekening} — {r.namaKegiatan}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="tx-uraian" className="mb-1 block text-xs font-medium text-slate-700">
                  Uraian Pembelian / Kegiatan
                </label>
                <input
                  id="tx-uraian"
                  type="text"
                  value={uraian}
                  onChange={(e) => setUraian(e.target.value)}
                  placeholder="Contoh: Pengadaan Buku Paket Bahasa Indonesia Kelas 5"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-penerima" className="mb-1 block text-xs font-medium text-slate-700">
                    Nama Rekanan / Toko / Penerima
                  </label>
                  <input
                    id="tx-penerima"
                    type="text"
                    value={penerima}
                    onChange={(e) => setPenerima(e.target.value)}
                    placeholder="Contoh: CV Cerdas Mandiri"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tx-bruto" className="mb-1 block text-xs font-medium text-slate-700">
                    Nominal Bruto (Rp)
                  </label>
                  <input
                    id="tx-bruto"
                    type="number"
                    min={1000}
                    step={500}
                    value={jumlahBruto}
                    onChange={(e) => setJumlahBruto(e.target.value)}
                    placeholder="2500000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-alamat" className="mb-1 block text-xs font-medium text-slate-700">
                    Alamat Rekanan
                  </label>
                  <input
                    id="tx-alamat"
                    type="text"
                    value={alamatPenerima}
                    onChange={(e) => setAlamatPenerima(e.target.value)}
                    placeholder="Jl. Pendidikan No. 5"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tx-npwp" className="mb-1 block text-xs font-medium text-slate-700">
                    NPWP Rekanan (Opsional)
                  </label>
                  <input
                    id="tx-npwp"
                    type="text"
                    value={npwpPenerima}
                    onChange={(e) => setNpwpPenerima(e.target.value)}
                    placeholder="01.234.567.8-001.000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600">Estimasi Pajak BOS (PPN/PPh):</span>
                  <span className="font-mono font-medium tabular-nums text-slate-900">
                    PPN {formatRupiah(liveTaxPreview.ppn)} · PPh22{' '}
                    {formatRupiah(liveTaxPreview.pph22)} · PPh23{' '}
                    {formatRupiah(liveTaxPreview.pph23)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-medium text-slate-700">Nilai Dibayar Netto:</span>
                  <span className="font-mono font-bold tabular-nums text-teal-800">
                    {formatRupiah(liveTaxPreview.netto)}
                  </span>
                </div>
              </div>

              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setEditingTx(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting
                    ? 'Menyimpan...'
                    : editingTx
                      ? 'Simpan Perubahan'
                      : 'Simpan BKU & Buat Paket SPJ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Delete Single / Delete All Confirmation Modal */}
      {deleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="delete-modal-title" className="text-base font-semibold text-slate-900">
                  {deleteConfirm.mode === 'single'
                    ? `Hapus Transaksi ${deleteConfirm.tx.noBukti}?`
                    : 'Hapus Seluruh Data BKU & SPJ?'}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {deleteConfirm.mode === 'single' ? (
                    <>
                      Transaksi{' '}
                      <span className="font-semibold text-slate-900">
                        {deleteConfirm.tx.uraian}
                      </span>{' '}
                      ({formatRupiah(deleteConfirm.tx.jumlahBruto)}) beserta paket SPJ
                      (Kuitansi, BAST, dan Nota Pesanan) terkait akan dihapus permanen.
                    </>
                  ) : (
                    <>
                      Seluruh{' '}
                      <span className="font-semibold text-slate-900">
                        {transactions.length} transaksi BKU
                      </span>{' '}
                      dan{' '}
                      <span className="font-semibold text-slate-900">
                        {spjPackages.length} paket dokumen SPJ
                      </span>{' '}
                      akan dihapus. Tindakan ini tidak dapat dibatalkan.
                    </>
                  )}
                </p>

                {deleteConfirm.mode === 'all' && rapbs.length > 0 && (
                  <label className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearIncludeRapbs}
                      onChange={(e) => setClearIncludeRapbs(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <span>
                      Hapus juga seluruh pos anggaran RAPBS ({rapbs.length} item)
                    </span>
                  </label>
                )}

                {deleteError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                    {deleteError}
                  </div>
                )}

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => {
                      setDeleteConfirm(null);
                      setDeleteError(null);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleConfirmDelete}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deleting
                      ? 'Menghapus...'
                      : deleteConfirm.mode === 'single'
                        ? 'Ya, Hapus Transaksi'
                        : 'Ya, Hapus Semua Data'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
