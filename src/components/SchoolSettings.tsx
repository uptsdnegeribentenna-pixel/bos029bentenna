import React, { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { SchoolProfile } from '../types/bos';

interface SchoolSettingsProps {
  school: SchoolProfile;
  onSaveSchool: (updated: SchoolProfile) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export const SchoolSettings: React.FC<SchoolSettingsProps> = ({
  school,
  onSaveSchool,
  onResetDemo,
}) => {
  const [form, setForm] = useState<SchoolProfile>(school);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setForm(school);
  }, [school]);

  const handleChange = (field: keyof SchoolProfile, value: string | number) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setSavedNotice(false);
  };

  const handleLogoUpload = async (
    field: 'logoKiri' | 'logoKanan',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readImageAsDataUrl(file);
    handleChange(field, dataUrl);
    e.target.value = '';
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
              Data dan logo ini otomatis muncul pada Kop Surat Kuitansi, Berita Acara Serah Terima, dan Nota Pesanan PDF.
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
              Kop Dinas / Pemda (Gunakan pemisah <code className="font-mono">·</code> untuk 2 baris)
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
              Alamat Jalan / Desa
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
            <label htmlFor="set-kec" className="mb-1 block text-xs font-medium text-slate-700">
              Kecamatan (Kota TTD Kuitansi)
            </label>
            <input
              id="set-kec"
              type="text"
              value={form.kecamatan}
              onChange={(e) => handleChange('kecamatan', e.target.value)}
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
          <div>
            <label htmlFor="set-prov" className="mb-1 block text-xs font-medium text-slate-700">
              Provinsi
            </label>
            <input
              id="set-prov"
              type="text"
              value={form.provinsi}
              onChange={(e) => handleChange('provinsi', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="set-pos" className="mb-1 block text-xs font-medium text-slate-700">
              Kode Pos
            </label>
            <input
              id="set-pos"
              type="text"
              value={form.kodePos}
              onChange={(e) => handleChange('kodePos', e.target.value)}
              placeholder="Contoh: 92965"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Kop Surat Dual Logo Uploaders */}
        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center gap-3">
              {form.logoKiri ? (
                <img
                  src={form.logoKiri}
                  alt="Logo Pemda Kiri"
                  className="h-12 w-12 rounded object-contain bg-white p-1 border border-slate-200"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded border border-dashed border-slate-300 bg-white text-slate-400">
                  <ImagePlus className="h-5 w-5" />
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-slate-900">Logo Daerah / Pemda (Kiri Kop)</p>
                <p className="text-[11px] text-slate-500">Format PNG / JPG transparan</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="logo-kiri-input"
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Pilih Logo
                <input
                  id="logo-kiri-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleLogoUpload('logoKiri', e)}
                  className="sr-only"
                />
              </label>
              {form.logoKiri && (
                <button
                  type="button"
                  onClick={() => handleChange('logoKiri', '')}
                  aria-label="Hapus logo kiri"
                  className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center gap-3">
              {form.logoKanan ? (
                <img
                  src={form.logoKanan}
                  alt="Logo Sekolah Kanan"
                  className="h-12 w-12 rounded object-contain bg-white p-1 border border-slate-200"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded border border-dashed border-slate-300 bg-white text-slate-400">
                  <ImagePlus className="h-5 w-5" />
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-slate-900">Logo Sekolah (Kanan Kop)</p>
                <p className="text-[11px] text-slate-500">Format PNG / JPG transparan</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="logo-kanan-input"
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Pilih Logo
                <input
                  id="logo-kanan-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleLogoUpload('logoKanan', e)}
                  className="sr-only"
                />
              </label>
              {form.logoKanan && (
                <button
                  type="button"
                  onClick={() => handleChange('logoKanan', '')}
                  aria-label="Hapus logo kanan"
                  className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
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
              Pengaturan sekolah, logo kop, dan penandatangan berhasil disimpan.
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
