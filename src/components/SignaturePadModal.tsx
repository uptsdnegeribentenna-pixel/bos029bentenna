import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eraser, PenTool, RotateCcw, ShieldCheck, X, XCircle } from 'lucide-react';
import type { SpjDocumentPackage, UserRole } from '../types/bos';
import { formatRupiah } from '../utils/bosLogic';

interface SignaturePadModalProps {
  spj: SpjDocumentPackage;
  activeRole: UserRole;
  onClose: () => void;
  onSubmitSignature: (payload: {
    role: UserRole | 'penyedia';
    namaPenandatangan: string;
    nip: string;
    jabatan: string;
    signatureDataUrl: string;
    action: 'sign_only' | 'submit' | 'approve' | 'reject';
    catatanRevisi?: string;
  }) => Promise<void>;
}

const ROLE_DEFAULTS = (spj: SpjDocumentPackage) => ({
  bendahara: {
    nama: spj.sekolah.namaBendahara,
    nip: spj.sekolah.nipBendahara,
    jabatan: 'Bendahara Dana BOS',
    savedSig: spj.sekolah.ttdBendahara,
  },
  kepala_sekolah: {
    nama: spj.sekolah.namaKepalaSekolah,
    nip: spj.sekolah.nipKepalaSekolah,
    jabatan: 'Kepala Sekolah',
    savedSig: spj.sekolah.ttdKepalaSekolah,
  },
  verifikator: {
    nama: 'Tim Verifikator BOS Dinas',
    nip: '19820519 200902 1 003',
    jabatan: 'Verifikator Dinas Pendidikan',
    savedSig: undefined,
  },
  penyedia: {
    nama: spj.penerima,
    nip: '-',
    jabatan: 'Pimpinan / Perwakilan Rekanan',
    savedSig: undefined,
  },
});

export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({
  spj,
  activeRole,
  onClose,
  onSubmitSignature,
}) => {
  const [signerRole, setSignerRole] = useState<UserRole | 'penyedia'>(activeRole);
  const defaults = ROLE_DEFAULTS(spj)[signerRole];

  const [nama, setNama] = useState(defaults.nama);
  const [nip, setNip] = useState(defaults.nip);
  const [jabatan, setJabatan] = useState(defaults.jabatan);
  const [hasStroke, setHasStroke] = useState(false);
  const [usingSaved, setUsingSaved] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [catatanRevisi, setCatatanRevisi] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    const next = ROLE_DEFAULTS(spj)[signerRole];
    setNama(next.nama);
    setNip(next.nip);
    setJabatan(next.jabatan);
    setUsingSaved(false);
    clearCanvas();
  }, [signerRole, spj]);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
    setUsingSaved(false);
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPointerPos(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
    setUsingSaved(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasStroke(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleApplySaved = () => {
    if (!defaults.savedSig) return;
    setUsingSaved(true);
    setHasStroke(true);
  };

  const getSignatureDataUrl = (): string | null => {
    if (usingSaved && defaults.savedSig) {
      return defaults.savedSig;
    }
    if (!hasStroke || !canvasRef.current) return null;
    return canvasRef.current.toDataURL('image/png');
  };

  const handleAction = async (action: 'sign_only' | 'submit' | 'approve' | 'reject') => {
    setError(null);
    if (action === 'reject') {
      if (!catatanRevisi.trim()) {
        setError('Tuliskan catatan revisi agar bendahara dapat memperbaiki dokumen.');
        return;
      }
      setSubmitting(true);
      try {
        await onSubmitSignature({
          role: signerRole,
          namaPenandatangan: nama,
          nip,
          jabatan,
          signatureDataUrl: '',
          action: 'reject',
          catatanRevisi: catatanRevisi.trim(),
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengirim revisi.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const sigDataUrl = getSignatureDataUrl();
    if (!sigDataUrl) {
      setError('Silakan gambar tanda tangan di kanvas atau gunakan tanda tangan tersimpan.');
      return;
    }
    if (!nama.trim()) {
      setError('Nama penandatangan wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitSignature({
        role: signerRole,
        namaPenandatangan: nama.trim(),
        nip: nip.trim() || '-',
        jabatan: jabatan.trim(),
        signatureDataUrl: sigDataUrl,
        action,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tanda tangan digital.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sig-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="sig-modal-title" className="text-lg font-semibold text-slate-900">
              Tanda Tangan Digital &amp; Verifikasi SPJ
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {spj.nomorKuitansi} · {spj.penerima} ·{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700">
                {formatRupiah(spj.jumlahBruto)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal tanda tangan"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Pihak Penandatangan
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'bendahara', label: 'Bendahara BOS' },
                  { id: 'kepala_sekolah', label: 'Kepala Sekolah' },
                  { id: 'verifikator', label: 'Verifikator' },
                  { id: 'penyedia', label: 'Penyedia' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSignerRole(opt.id)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    signerRole === opt.id
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="sig-nama" className="mb-1 block text-xs font-medium text-slate-700">
                Nama Penandatangan
              </label>
              <input
                id="sig-nama"
                type="text"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sig-nip" className="mb-1 block text-xs font-medium text-slate-700">
                NIP / Identitas
              </label>
              <input
                id="sig-nip"
                type="text"
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sig-jabatan" className="mb-1 block text-xs font-medium text-slate-700">
                Jabatan Resmi
              </label>
              <input
                id="sig-jabatan"
                type="text"
                value={jabatan}
                onChange={(e) => setJabatan(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                Kanvas Tanda Tangan Digital (Tersertifikasi QR &amp; Hash)
              </span>
              <div className="flex items-center gap-2">
                {defaults.savedSig && (
                  <button
                    type="button"
                    onClick={handleApplySaved}
                    className="inline-flex items-center gap-1.5 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 transition-colors"
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    Pakai TTD Tersimpan
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Bersihkan
                </button>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
              {usingSaved && defaults.savedSig ? (
                <div className="flex h-40 items-center justify-center bg-white p-4">
                  <img
                    src={defaults.savedSig}
                    alt="Tanda tangan tersimpan"
                    className="max-h-28 object-contain"
                  />
                </div>
              ) : (
                <canvas
                  ref={canvasRef}
                  width={600}
                  height={160}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  data-testid="signature-canvas"
                  className="h-40 w-full cursor-crosshair touch-none bg-white"
                />
              )}
              {!hasStroke && !usingSaved && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                  Goreskan tanda tangan di area ini menggunakan mouse atau layar sentuh
                </div>
              )}
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
              Sidik Dokumen: {spj.documentHash} · TTE otomatis disematkan ke Kuitansi, BAST &amp; Nota Pesanan
            </p>
          </div>

          {showRejectBox && (
            <div className="rounded-lg border border-red-200 bg-red-50/70 p-4">
              <label htmlFor="catatan-revisi" className="mb-1 block text-xs font-semibold text-red-900">
                Catatan Revisi untuk Bendahara
              </label>
              <textarea
                id="catatan-revisi"
                rows={2}
                value={catatanRevisi}
                onChange={(e) => setCatatanRevisi(e.target.value)}
                placeholder="Contoh: Lampirkan rincian PPh 22 dan sesuaikan kode rekening RAPBS..."
                className="w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-red-500 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2">
            {(signerRole === 'kepala_sekolah' || signerRole === 'verifikator') && (
              <>
                {!showRejectBox ? (
                  <button
                    type="button"
                    onClick={() => setShowRejectBox(true)}
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Minta Revisi
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAction('reject')}
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700 transition-colors"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Kirim Catatan Revisi
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleAction('sign_only')}
              disabled={submitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Simpan TTD Saja
            </button>
            {signerRole === 'bendahara' && (
              <button
                type="button"
                onClick={() => handleAction('submit')}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
              >
                <CheckCircle2 className="h-4 w-4" />
                TTD &amp; Ajukan Verifikasi
              </button>
            )}
            {(signerRole === 'kepala_sekolah' || signerRole === 'verifikator') && (
              <button
                type="button"
                onClick={() => handleAction('approve')}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
              >
                <ShieldCheck className="h-4 w-4" />
                Setujui &amp; Terbitkan TTE
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
