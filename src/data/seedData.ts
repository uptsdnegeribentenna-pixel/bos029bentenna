import type {
  BkuTransaction,
  BosAppState,
  RapbsItem,
  SchoolProfile,
  SpjDocumentPackage,
  VerificationNotification,
} from '../types/bos';
import { computeDocumentFingerprint, terbilang } from '../utils/bosLogic';

// Minimal crisp handwritten SVG signature encoded as data URL for realistic demo seed
function makeSignatureSvgDataUrl(name: string, color = '#0f172a'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80" viewBox="0 0 240 80">
    <path d="M22 54 C 34 18, 52 18, 48 50 C 46 62, 66 28, 82 36 C 95 42, 86 58, 108 46 C 128 36, 146 24, 162 44 C 172 56, 194 34, 218 42" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M30 64 Q 115 58 205 62" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>
    <text x="120" y="75" font-family="sans-serif" font-size="8" fill="#64748b" text-anchor="middle">${name}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const defaultSchoolProfile: SchoolProfile = {
  namaSekolah: 'SDN 01 Harapan Nusantara',
  npsn: '20109988',
  jenjang: 'SD',
  statusSekolah: 'Negeri',
  alamat: 'Jl. Merdeka Pendidikan No. 14',
  kecamatan: 'Kebayoran Baru',
  kabupaten: 'Jakarta Selatan',
  provinsi: 'DKI Jakarta',
  kodePos: '12160',
  telepon: '(021) 720-1122',
  email: 'sdn01harapan@disdik.jakarta.go.id',
  kopDinas: 'PEMERINTAH PROVINSI DKI JAKARTA · DINAS PENDIDIKAN',
  tahunAnggaran: '2026',
  tahapBos: 'Tahap 1 (Jan–Jun)',
  paguTotalBos: 185_000_000,
  namaKepalaSekolah: 'Drs. H. Ahmad Fauzi, M.Pd.',
  nipKepalaSekolah: '19710412 199803 1 004',
  namaBendahara: 'Siti Rahmawati, S.Pd.',
  nipBendahara: '19860817 201001 2 018',
  namaPengurusBarang: 'Budi Santoso, S.Kom.',
  nipPengurusBarang: '19900214 201903 1 009',
  ttdKepalaSekolah: makeSignatureSvgDataUrl('Ahmad Fauzi', '#0f172a'),
  ttdBendahara: makeSignatureSvgDataUrl('Siti Rahmawati', '#0f766e'),
};

export const seedRapbs: RapbsItem[] = [
  {
    id: 'rapbs-1',
    kodeKegiatan: '03.03.01',
    namaKegiatan: 'Pelaksanaan Pembelajaran & Penilaian',
    kodeRekening: '5.1.02.01.0001',
    uraian: 'Belanja Alat Tulis Kantor & Bahan Cetak Ujian',
    volume: 1,
    satuan: 'Paket',
    hargaSatuan: 14_500_000,
    jumlahPagu: 14_500_000,
    sumberDana: 'BOS Reguler',
    tahap: 'Tahap 1',
  },
  {
    id: 'rapbs-2',
    kodeKegiatan: '05.05.01',
    namaKegiatan: 'Pengembangan Perpustakaan Sekolah',
    kodeRekening: '5.2.05.01.0001',
    uraian: 'Pengadaan Buku Teks & Referensi Kurikulum Merdeka',
    volume: 250,
    satuan: 'Eks',
    hargaSatuan: 75_000,
    jumlahPagu: 18_750_000,
    sumberDana: 'BOS Reguler',
    tahap: 'Tahap 1',
  },
  {
    id: 'rapbs-3',
    kodeKegiatan: '05.08.02',
    namaKegiatan: 'Pemeliharaan Sarana dan Prasarana',
    kodeRekening: '5.1.02.03.0002',
    uraian: 'Jasa Servis Berkala AC & Perbaikan Meubelair Kelas',
    volume: 12,
    satuan: 'Unit',
    hargaSatuan: 750_000,
    jumlahPagu: 9_000_000,
    sumberDana: 'BOS Reguler',
    tahap: 'Tahap 1',
  },
  {
    id: 'rapbs-4',
    kodeKegiatan: '06.07.01',
    namaKegiatan: 'Langganan Daya dan Jasa',
    kodeRekening: '5.1.02.02.0005',
    uraian: 'Layanan Internet Sekolah & Pemeliharaan Jaringan',
    volume: 6,
    satuan: 'Bulan',
    hargaSatuan: 1_250_000,
    jumlahPagu: 7_500_000,
    sumberDana: 'BOS Reguler',
    tahap: 'Tahap 1',
  },
  {
    id: 'rapbs-5',
    kodeKegiatan: '05.02.03',
    namaKegiatan: 'Pengadaan Perangkat TIK Pembelajaran',
    kodeRekening: '5.2.02.10.0001',
    uraian: 'Pengadaan Proyektor LCD Ruang Kelas',
    volume: 2,
    satuan: 'Unit',
    hargaSatuan: 6_660_000,
    jumlahPagu: 13_320_000,
    sumberDana: 'BOS Reguler',
    tahap: 'Tahap 1',
  },
];

export const seedTransactions: BkuTransaction[] = [
  {
    id: 'tx-001',
    tanggal: '2026-02-12',
    noBukti: 'BKU-001',
    kodeKegiatan: '03.03.01',
    kodeRekening: '5.1.02.01.0001',
    uraian: 'Pengadaan Kertas HVS A4, Tinta Printer, dan Alat Tulis Ujian Tengah Semester',
    penerima: 'CV Pustaka Mandiri Jaya',
    alamatPenerima: 'Jl. Fatmawati Raya No. 48, Jakarta Selatan',
    npwpPenerima: '01.482.910.4-015.000',
    jumlahBruto: 4_440_000,
    ppn: 440_000,
    pph21: 0,
    pph22: 60_000,
    pph23: 0,
    jumlahNetto: 3_940_000,
    jenisBelanja: 'barang',
    items: [
      {
        namaBarang: 'Kertas HVS A4 80gr Sinar Dunia',
        spesifikasi: '1 Dus isi 5 Rim',
        volume: 12,
        satuan: 'Dus',
        hargaSatuan: 265_000,
        jumlah: 3_180_000,
      },
      {
        namaBarang: 'Tinta Epson 003 Original CMYK',
        spesifikasi: 'Botol 65ml warna lengkap',
        volume: 12,
        satuan: 'Botol',
        hargaSatuan: 105_000,
        jumlah: 1_260_000,
      },
    ],
    source: 'seed',
    spjId: 'spj-001',
    rapbsMatchId: 'rapbs-1',
  },
  {
    id: 'tx-002',
    tanggal: '2026-02-24',
    noBukti: 'BKU-002',
    kodeKegiatan: '05.05.01',
    kodeRekening: '5.2.05.01.0001',
    uraian: 'Pembelian Buku Pendamping & Referensi Literasi Kurikulum Merdeka',
    penerima: 'PT Penerbit Pelita Ilmu',
    alamatPenerima: 'Jl. Kemang Timur No. 21, Jakarta Selatan',
    npwpPenerima: '02.771.409.2-017.000',
    jumlahBruto: 8_880_000,
    ppn: 880_000,
    pph21: 0,
    pph22: 120_000,
    pph23: 0,
    jumlahNetto: 7_880_000,
    jenisBelanja: 'modal',
    items: [
      {
        namaBarang: 'Buku Panduan Sains & Matematika SD',
        spesifikasi: 'Hardcover, 180 halaman, Cetakan 2026',
        volume: 80,
        satuan: 'Eks',
        hargaSatuan: 68_000,
        jumlah: 5_440_000,
      },
      {
        namaBarang: 'Buku Pengayaan Literasi Nusantara',
        spesifikasi: 'Softcover Full Color',
        volume: 80,
        satuan: 'Eks',
        hargaSatuan: 43_000,
        jumlah: 3_440_000,
      },
    ],
    source: 'seed',
    spjId: 'spj-002',
    rapbsMatchId: 'rapbs-2',
  },
  {
    id: 'tx-003',
    tanggal: '2026-03-04',
    noBukti: 'BKU-003',
    kodeKegiatan: '05.08.02',
    kodeRekening: '5.1.02.03.0002',
    uraian: 'Jasa Servis Berkala & Pembersihan 10 Unit AC Ruang Kelas',
    penerima: 'CV Sejuk Sentosa Teknik',
    alamatPenerima: 'Jl. Radio Dalam No. 7, Jakarta Selatan',
    npwpPenerima: '03.112.884.1-012.000',
    jumlahBruto: 1_850_000,
    ppn: 0,
    pph21: 0,
    pph22: 0,
    pph23: 37_000,
    jumlahNetto: 1_813_000,
    jenisBelanja: 'jasa',
    items: [
      {
        namaBarang: 'Jasa Cuci & Tune-up AC Split 1 PK',
        spesifikasi: 'Termasuk pengecekan freon R32',
        volume: 10,
        satuan: 'Unit',
        hargaSatuan: 125_000,
        jumlah: 1_250_000,
      },
      {
        namaBarang: 'Penggantian Kapasitor & Isi Ulang Freon',
        spesifikasi: 'Unit kelas 4A dan Ruang Guru',
        volume: 2,
        satuan: 'Unit',
        hargaSatuan: 300_000,
        jumlah: 600_000,
      },
    ],
    source: 'seed',
    spjId: 'spj-003',
    rapbsMatchId: 'rapbs-3',
  },
  {
    id: 'tx-004',
    tanggal: '2026-03-11',
    noBukti: 'BKU-004',
    kodeKegiatan: '05.02.03',
    kodeRekening: '5.2.02.10.0001',
    uraian: 'Pengadaan 1 Unit Proyektor LCD Epson EB-X500 Ruang Kelas 6',
    penerima: 'PT Graha Teknologi Edukasi',
    alamatPenerima: 'Jl. Panglima Polim IX No. 12, Jakarta Selatan',
    npwpPenerima: '01.908.342.7-014.000',
    jumlahBruto: 6_660_000,
    ppn: 660_000,
    pph21: 0,
    pph22: 90_000,
    pph23: 0,
    jumlahNetto: 5_910_000,
    jenisBelanja: 'modal',
    items: [
      {
        namaBarang: 'Proyektor LCD 3600 Lumens XGA',
        spesifikasi: 'Garansi resmi 2 tahun + kabel HDMI 10m',
        volume: 1,
        satuan: 'Unit',
        hargaSatuan: 6_660_000,
        jumlah: 6_660_000,
      },
    ],
    source: 'seed',
    rapbsMatchId: 'rapbs-5',
  },
];

function buildSeedSpj(
  tx: BkuTransaction,
  id: string,
  seq: number,
  status: SpjDocumentPackage['status'],
  withBendaharaSig: boolean,
  withKepalaSig: boolean
): SpjDocumentPackage {
  const nums = {
    nomorNotaPesanan: `NP/${String(seq).padStart(3, '0')}/BOS/II/2026`,
    nomorBast: `BAST/${String(seq).padStart(3, '0')}/BOS/II/2026`,
    nomorKuitansi: `${tx.noBukti}/BOS/II/2026`,
  };
  const hash = computeDocumentFingerprint({
    id,
    ...nums,
    jumlahBruto: tx.jumlahBruto,
    penerima: tx.penerima,
    tanggalKuitansi: tx.tanggal,
  });

  return {
    id,
    transactionId: tx.id,
    noBuktiBku: tx.noBukti,
    ...nums,
    tanggalNotaPesanan: '2026-02-09',
    tanggalBast: '2026-02-11',
    tanggalKuitansi: tx.tanggal,
    batasPengiriman: '2026-02-11',
    sekolah: defaultSchoolProfile,
    penerima: tx.penerima,
    alamatPenerima: tx.alamatPenerima,
    npwpPenerima: tx.npwpPenerima,
    kodeKegiatan: tx.kodeKegiatan,
    kodeRekening: tx.kodeRekening,
    uraianKegiatan: tx.uraian,
    jenisBelanja: tx.jenisBelanja,
    items: tx.items,
    jumlahBruto: tx.jumlahBruto,
    ppn: tx.ppn,
    pph21: tx.pph21,
    pph22: tx.pph22,
    pph23: tx.pph23,
    jumlahNetto: tx.jumlahNetto,
    terbilang: terbilang(tx.jumlahBruto),
    status,
    signatures: {
      ...(withBendaharaSig
        ? {
            bendahara: {
              role: 'bendahara',
              namaPenandatangan: defaultSchoolProfile.namaBendahara,
              nip: defaultSchoolProfile.nipBendahara,
              jabatan: 'Bendahara Dana BOS',
              signatureDataUrl: defaultSchoolProfile.ttdBendahara!,
              signedAt: '2026-02-12T09:15:00.000Z',
              certificateHash: `${hash}-BND`,
              verificationCode: `VER-${seq}-BND`,
            },
          }
        : {}),
      ...(withKepalaSig
        ? {
            kepalaSekolah: {
              role: 'kepala_sekolah',
              namaPenandatangan: defaultSchoolProfile.namaKepalaSekolah,
              nip: defaultSchoolProfile.nipKepalaSekolah,
              jabatan: 'Kepala Sekolah',
              signatureDataUrl: defaultSchoolProfile.ttdKepalaSekolah!,
              signedAt: '2026-02-12T11:30:00.000Z',
              certificateHash: `${hash}-KS`,
              verificationCode: `VER-${seq}-KS`,
            },
          }
        : {}),
    },
    createdAt: '2026-02-12T09:00:00.000Z',
    updatedAt: '2026-02-12T11:30:00.000Z',
    pdfSavedAt: withKepalaSig ? '2026-02-12T11:31:00.000Z' : undefined,
    documentHash: hash,
  };
}

export const seedSpjPackages: SpjDocumentPackage[] = [
  buildSeedSpj(seedTransactions[0], 'spj-001', 1, 'terverifikasi', true, true),
  buildSeedSpj(seedTransactions[1], 'spj-002', 2, 'menunggu_verifikasi', true, false),
  buildSeedSpj(seedTransactions[2], 'spj-003', 3, 'draft', false, false),
];

export const seedNotifications: VerificationNotification[] = [
  {
    id: 'notif-1',
    spjId: 'spj-001',
    nomorKuitansi: 'BKU-001/BOS/II/2026',
    judul: 'SPJ Disetujui & Terverifikasi',
    pesan:
      'Paket SPJ Kuitansi, BAST, dan Nota Pesanan BKU-001 telah ditandatangani secara digital oleh Kepala Sekolah dan siap cetak PDF.',
    status: 'terverifikasi',
    actorName: defaultSchoolProfile.namaKepalaSekolah,
    actorRole: 'kepala_sekolah',
    createdAt: '2026-02-12T11:30:00.000Z',
    read: false,
  },
  {
    id: 'notif-2',
    spjId: 'spj-002',
    nomorKuitansi: 'BKU-002/BOS/II/2026',
    judul: 'Menunggu Verifikasi Kepala Sekolah',
    pesan:
      'Bendahara telah menandatangani dan mengajukan paket SPJ BKU-002 (Pengadaan Buku Kurikulum Merdeka) untuk verifikasi TTE.',
    status: 'menunggu_verifikasi',
    actorName: defaultSchoolProfile.namaBendahara,
    actorRole: 'bendahara',
    createdAt: '2026-02-24T10:05:00.000Z',
    read: false,
  },
];

export function createInitialAppState(): BosAppState {
  return {
    school: defaultSchoolProfile,
    rapbs: seedRapbs,
    transactions: seedTransactions,
    spjPackages: seedSpjPackages,
    notifications: seedNotifications,
    activeRole: 'bendahara',
  };
}
