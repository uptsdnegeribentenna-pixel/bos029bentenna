import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, Save } from 'lucide-react';
import type { SchoolProfile } from '../types/bos';

interface SchoolSettingsProps {
  school: SchoolProfile;
  onSaveSchool: (updated: SchoolProfile) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export const SchoolSettings: React.FC<SchoolSettingsProps> = ({
  school,
  onSaveSchool,
  onResetDemo,
}) => {
  const [form, setForm] = useState<SchoolProfile>(school);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleChange = (field: keyof SchoolProfile, value: string | number) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setSavedNotice(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSchool(form);
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Identitas Sekolah &amp; Kop Dokumen SPJ
            </h2>
            <p className="text-xs text-slate-500">
              Data ini otomatis muncul pada Kop Surat Kuitansi, Berita Acara Serah Terima, dan Nota Pesanan PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Data Awal
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="set-kop" className="mb-1 block text-xs font-medium text-slate-700">
              Kop Dinas / Yayasan
            </label>
            <input
              id="set-kop"
              type="text"
              value={form.kopDinas}
              onChange={(e) => handleChange('kopDinas', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="set-npsn" className="mb-1 block text-xs font-medium text-slate-700">
              NPSN
            </label>
            <input
              id="set-npsn"
              type="text"
              value={form.npsn}
              onChange={(e) => handleChange('npsn', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="set-nama" className="mb-1 block text-xs font-medium text-slate-700">
              Nama Sekolah
            </label>
            <input
              id="set-nama"
              type="text"
              value={form.namaSekolah}
              onChange={(e) => handleChange('namaSekolah', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="set-tahun" className="mb-1 block text-xs font-medium text-slate-700">
              Tahun Anggaran
            </label>
            <input
              id="set-tahun"
              type="text"
              value={form.tahunAnggaran}
              onChange={(e) => handleChange('tahunAnggaran', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="set-tahap" className="mb-1 block text-xs font-medium text-slate-700">
              Tahap Penyaluran BOS
            </label>
            <select
              id="set-tahap"
              value={form.tahapBos}
              onChange={(e) =>
                handleChange('tahapBos', e.target.value as SchoolProfile['tahapBos'])
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="Tahap 1 (Jan–Jun)">Tahap 1 (Jan–Jun)</option>
              <option value="Tahap 2 (Jul–Des)">Tahap 2 (Jul–Des)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="set-alamat" className="mb-1 block text-xs font-medium text-slate-700">
              Alamat Jalan
            </label>
            <input
              id="set-alamat"
              type="text"
              value={form.alamat}
              onChange={(e) => handleChange('alamat', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="set-kab" className="mb-1 block text-xs font-medium text-slate-700">
              Kabupaten / Kota
            </label>
            <input
              id="set-kab"
              type="text"
              value={form.kabupaten}
              onChange={(e) => handleChange('kabupaten', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="border-b border-slate-200 pb-4 text-base font-semibold text-slate-900">
          Pejabat Penandatangan Dokumen BOS
        </h2>
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-800">Kepala Sekolah</p>
            <div>
              <label htmlFor="set-ks" className="mb-1 block text-xs text-slate-600">
                Nama Lengkap &amp; Gelar
              </label>
              <input
                id="set-ks"
                type="text"
                value={form.namaKepalaSekolah}
                onChange={(e) => handleChange('namaKepalaSekolah', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="set-nip-ks" className="mb-1 block text-xs text-slate-600">
                NIP
              </label>
              <input
                id="set-nip-ks"
                type="text"
                value={form.nipKepalaSekolah}
                onChange={(e) => handleChange('nipKepalaSekolah', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-800">Bendahara Dana BOS</p>
            <div>
              <label htmlFor="set-bnd" className="mb-1 block text-xs text-slate-600">
                Nama Lengkap &amp; Gelar
              </label>
              <input
                id="set-bnd"
                type="text"
                value={form.namaBendahara}
                onChange={(e) => handleChange('namaBendahara', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="set-nip-bnd" className="mb-1 block text-xs text-slate-600">
                NIP
              </label>
              <input
                id="set-nip-bnd"
                type="text"
                value={form.nipBendahara}
                onChange={(e) => handleChange('nipBendahara', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-800">Pengurus Barang (BAST)</p>
            <div>
              <label htmlFor="set-pb" className="mb-1 block text-xs text-slate-600">
                Nama Lengkap &amp; Gelar
              </label>
              <input
                id="set-pb"
                type="text"
                value={form.namaPengurusBarang}
                onChange={(e) => handleChange('namaPengurusBarang', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="set-nip-pb" className="mb-1 block text-xs text-slate-600">
                NIP
              </label>
              <input
                id="set-nip-pb"
                type="text"
                value={form.nipPengurusBarang}
                onChange={(e) => handleChange('nipPengurusBarang', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Pengaturan sekolah dan pejabat penandatangan berhasil disimpan.
            </span>
          ) : (
            <span className="text-xs text-slate-500">
              Perubahan langsung memperbarui seluruh draf dokumen SPJ.
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan Sekolah'}
          </button>
        </div>
      </div>
    </form>
  );
};
