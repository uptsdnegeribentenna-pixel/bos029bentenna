import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  FileCheck2,
  FileUp,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BkuRapbsImporter } from './components/BkuRapbsImporter';
import { NotificationDrawer } from './components/NotificationDrawer';
import { OverviewDashboard } from './components/OverviewDashboard';
import { SchoolSettings } from './components/SchoolSettings';
import { SignaturePadModal } from './components/SignaturePadModal';
import { SpjDocumentPreview } from './components/SpjDocumentPreview';
import { TransactionsLedger } from './components/TransactionsLedger';
import { defaultSchoolProfile } from './data/seedData';
import type {
  BkuTransaction,
  JenisBelanja,
  RapbsItem,
  SchoolProfile,
  SpjDocumentPackage,
  UserRole,
  VerificationNotification,
} from './types/bos';

type ActiveView = 'overview' | 'ledger' | 'importer' | 'documents' | 'settings';

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Ringkasan', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'ledger', label: 'Buku Kas & SPJ', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'importer', label: 'Impor BKU/RAPBS', icon: <FileUp className="h-4 w-4" /> },
  { id: 'documents', label: 'Dokumen & TTE', icon: <FileCheck2 className="h-4 w-4" /> },
  { id: 'settings', label: 'Pengaturan', icon: <Settings className="h-4 w-4" /> },
];

const VIEW_TITLES: Record<ActiveView, string> = {
  overview: 'Ringkasan Pelaporan Dana BOS',
  ledger: 'Buku Kas Umum & Generator SPJ',
  importer: 'Impor Otomatis BKU & RAPBS (PDF)',
  documents: 'Kuitansi, BAST, Nota Pesanan & TTE',
  settings: 'Identitas Sekolah & Penandatangan',
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [school, setSchool] = useState<SchoolProfile>(defaultSchoolProfile);
  const [rapbs, setRapbs] = useState<RapbsItem[]>([]);
  const [transactions, setTransactions] = useState<BkuTransaction[]>([]);
  const [spjPackages, setSpjPackages] = useState<SpjDocumentPackage[]>([]);
  const [notifications, setNotifications] = useState<VerificationNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeRole, setActiveRole] = useState<UserRole>('bendahara');
  const [selectedSpjId, setSelectedSpjId] = useState<string | null>(null);
  const [signingSpj, setSigningSpj] = useState<SpjDocumentPackage | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [liveToast, setLiveToast] = useState<VerificationNotification | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((notif: VerificationNotification) => {
    setLiveToast(notif);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setLiveToast(null);
    }, 6000);
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const resp = await fetch('/api/state');
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.school) setSchool(data.school);
      if (Array.isArray(data.rapbs)) setRapbs(data.rapbs);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.spjPackages)) {
        setSpjPackages(data.spjPackages);
        setSelectedSpjId((prev) => prev || data.spjPackages[0]?.id || null);
      }
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialState();
  }, [fetchInitialState]);

  useEffect(() => {
    let closed = false;
    let reconnectDelay = 1000;
    let timerId: number | null = null;

    const connectWs = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        reconnectDelay = 1000;
        ws.send(JSON.stringify({ event: 'client:role', role: activeRole }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as { event: string; payload: any };
          if (msg.event === 'state:init') {
            setSchool(msg.payload.school);
            setRapbs(msg.payload.rapbs);
            setTransactions(msg.payload.transactions);
            setSpjPackages(msg.payload.spjPackages);
            setNotifications(msg.payload.notifications);
            setLoading(false);
          } else if (msg.event === 'state:sync') {
            if (msg.payload.school) setSchool(msg.payload.school);
            if (msg.payload.rapbs) setRapbs(msg.payload.rapbs);
            if (msg.payload.transactions) setTransactions(msg.payload.transactions);
            if (msg.payload.spjPackages) setSpjPackages(msg.payload.spjPackages);
          } else if (msg.event === 'school:updated') {
            setSchool(msg.payload);
          } else if (msg.event === 'spj:list') {
            setSpjPackages(msg.payload);
          } else if (msg.event === 'spj:updated') {
            const updated = msg.payload as SpjDocumentPackage;
            setSpjPackages((prev) =>
              prev.some((s) => s.id === updated.id)
                ? prev.map((s) => (s.id === updated.id ? updated : s))
                : [updated, ...prev]
            );
          } else if (msg.event === 'notification:new') {
            const notif = msg.payload as VerificationNotification;
            setNotifications((prev) =>
              prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev].slice(0, 50)
            );
            showToast(notif);
          } else if (msg.event === 'notifications:sync') {
            setNotifications(msg.payload);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          timerId = window.setTimeout(connectWs, reconnectDelay);
          reconnectDelay = Math.min(reconnectDelay * 2, 10000);
        }
      };
    };

    connectWs();

    return () => {
      closed = true;
      if (timerId) window.clearTimeout(timerId);
      wsRef.current?.close();
    };
  }, [showToast]);

  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: 'client:role', role: activeRole }));
    }
  }, [activeRole]);

  const navigateTo = (view: ActiveView, spjId?: string) => {
    if (spjId) setSelectedSpjId(spjId);
    setActiveView(view);
    setMobileNavOpen(false);
  };

  const handleCreateTransaction = async (payload: {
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
  }) => {
    const resp = await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Gagal mencatat belanja.');
    if (data.spjPackage) {
      setSelectedSpjId(data.spjPackage.id);
    }
    await fetchInitialState();
  };

  const handleGenerateSpj = async (transactionId: string) => {
    const resp = await fetch('/api/spj/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactionId }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Gagal membuat SPJ.');
    await fetchInitialState();
    if (data.spjPackage?.id) {
      navigateTo('documents', data.spjPackage.id);
    }
  };

  const handleGenerateAllSpj = async () => {
    const resp = await fetch('/api/spj/generate-all', { method: 'POST' });
    if (resp.ok) {
      await fetchInitialState();
    }
  };

  const handleCommitImport = async (payload: {
    transactions: BkuTransaction[];
    rapbsItems: RapbsItem[];
    schoolPatch?: Partial<SchoolProfile>;
    autoGenerateSpj: boolean;
    replaceExisting?: boolean;
  }) => {
    const resp = await fetch('/api/import/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Gagal menyimpan data impor.');
    if (data.school) {
      setSchool(data.school);
    }
    if (Array.isArray(data.spjPackages) && data.spjPackages.length > 0) {
      setSelectedSpjId(data.spjPackages[0].id);
    }
    await fetchInitialState();
  };

  const handleSignSpj = async (payload: {
    role: UserRole | 'penyedia';
    namaPenandatangan: string;
    nip: string;
    jabatan: string;
    signatureDataUrl: string;
    action: 'sign_only' | 'submit' | 'approve' | 'reject';
    catatanRevisi?: string;
  }) => {
    if (!signingSpj) return;
    const resp = await fetch(`/api/spj/${signingSpj.id}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Gagal memproses tanda tangan digital.');
    await fetchInitialState();
  };

  const handleSavePdfArchive = async (
    spjId: string,
    pdfBase64: string,
    fileName: string
  ) => {
    await fetch(`/api/spj/${spjId}/save-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64, fileName }),
    });
    await fetchInitialState();
  };

  const handleSaveSchool = async (updated: SchoolProfile) => {
    const resp = await fetch('/api/school', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    if (resp.ok) {
      await fetchInitialState();
    }
  };

  const handleResetDemo = async () => {
    await fetch('/api/reset-demo', { method: 'POST' });
    await fetchInitialState();
  };

  const handleMarkAllNotificationsRead = async () => {
    await fetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleSelectNotification = async (notif: VerificationNotification) => {
    if (!notif.read) {
      await fetch(`/api/notifications/${notif.id}/read`, { method: 'POST' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
      );
    }
    setNotifOpen(false);
    navigateTo('documents', notif.spjId);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="flex min-h-screen">
        {/* Sidebar Navigation (Desktop) */}
        <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-900 text-slate-100 lg:flex">
          <div className="border-b border-slate-800 px-6 py-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
                SI-BOSku
              </span>
            </div>
            <p className="mt-2 truncate text-xs text-slate-400">{school.namaSekolah}</p>
            <p className="font-mono text-[11px] text-slate-500">
              NPSN {school.npsn} · TA {school.tahunAnggaran}
            </p>
          </div>

          <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Navigasi Utama">
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Role Switcher inside sidebar footer */}
          <div className="border-t border-slate-800 p-4">
            <label
              htmlFor="role-switcher-desktop"
              className="mb-1.5 block text-[11px] font-medium text-slate-400"
            >
              Peran Aktif Verifikasi
            </label>
            <select
              id="role-switcher-desktop"
              value={activeRole}
              onChange={(e) => setActiveRole(e.target.value as UserRole)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 focus:border-teal-500 focus:outline-none"
            >
              <option value="bendahara">Bendahara BOS</option>
              <option value="kepala_sekolah">Kepala Sekolah</option>
              <option value="verifikator">Verifikator Dinas</option>
            </select>
          </div>
        </aside>

        {/* Mobile Drawer Navigation */}
        {mobileNavOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-10 flex w-72 flex-col bg-slate-900 text-slate-100">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                <span className="font-display text-lg font-bold">SI-BOSku</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Tutup menu"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 p-3">
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium ${
                      activeView === item.id
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
              <div className="border-t border-slate-800 p-4">
                <label
                  htmlFor="role-switcher-mobile"
                  className="mb-1.5 block text-[11px] font-medium text-slate-400"
                >
                  Peran Aktif
                </label>
                <select
                  id="role-switcher-mobile"
                  value={activeRole}
                  onChange={(e) => setActiveRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white"
                >
                  <option value="bendahara">Bendahara BOS</option>
                  <option value="kepala_sekolah">Kepala Sekolah</option>
                  <option value="verifikator">Verifikator Dinas</option>
                </select>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Header Bar */}
          <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Buka menu navigasi"
                className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg">
                  {VIEW_TITLES[activeView]}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label={`Notifikasi verifikasi (${unreadCount} belum dibaca)`}
                className="relative inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap transition-colors"
              >
                <Bell className="h-4 w-4 text-slate-600" />
                <span className="hidden sm:inline">Notifikasi</span>
                {unreadCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-700 px-1.5 font-mono text-[11px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => navigateTo('importer')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap transition-colors sm:px-4"
              >
                <FileUp className="h-4 w-4" />
                <span className="sm:hidden">Impor</span>
                <span className="hidden sm:inline">Impor BKU / RAPBS</span>
              </button>
            </div>
          </header>

          {/* Main Content Area */}
          <main className="flex-1 p-4 sm:p-8">
            <div className="mx-auto max-w-7xl">
              {loading ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
                      />
                    ))}
                  </div>
                  <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
                </div>
              ) : (
                <>
                  {activeView === 'overview' && (
                    <OverviewDashboard
                      school={school}
                      rapbs={rapbs}
                      transactions={transactions}
                      spjPackages={spjPackages}
                      notifications={notifications}
                      onNavigate={navigateTo}
                      onOpenSignModal={(spj) => setSigningSpj(spj)}
                    />
                  )}
                  {activeView === 'ledger' && (
                    <TransactionsLedger
                      transactions={transactions}
                      spjPackages={spjPackages}
                      rapbs={rapbs}
                      onCreateTransaction={handleCreateTransaction}
                      onGenerateSpj={handleGenerateSpj}
                      onGenerateAllSpj={handleGenerateAllSpj}
                      onOpenSpjDocument={(spjId) => navigateTo('documents', spjId)}
                    />
                  )}
                  {activeView === 'importer' && (
                    <BkuRapbsImporter
                      onCommitImport={handleCommitImport}
                      onNavigateSpj={() => navigateTo('documents')}
                    />
                  )}
                  {activeView === 'documents' && (
                    <SpjDocumentPreview
                      spjList={spjPackages}
                      selectedSpjId={selectedSpjId}
                      onSelectSpj={setSelectedSpjId}
                      activeRole={activeRole}
                      onOpenSignModal={(spj) => setSigningSpj(spj)}
                      onSavePdfArchive={handleSavePdfArchive}
                    />
                  )}
                  {activeView === 'settings' && (
                    <SchoolSettings
                      school={school}
                      onSaveSchool={handleSaveSchool}
                      onResetDemo={handleResetDemo}
                    />
                  )}
                </>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Digital Signature Modal */}
      {signingSpj && (
        <SignaturePadModal
          spj={signingSpj}
          activeRole={activeRole}
          onClose={() => setSigningSpj(null)}
          onSubmitSignature={handleSignSpj}
        />
      )}

      {/* Real-Time Notification Drawer */}
      <NotificationDrawer
        open={notifOpen}
        notifications={notifications}
        wsConnected={wsConnected}
        onClose={() => setNotifOpen(false)}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onSelectNotification={handleSelectNotification}
      />

      {/* Live Real-Time Toast Banner */}
      {liveToast && !signingSpj && !notifOpen && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-4 bottom-4 z-30 w-full max-w-sm rounded-xl border border-slate-200 bg-white p-4 shadow-lg"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-teal-800">{liveToast.judul}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{liveToast.pesan}</p>
              <button
                type="button"
                onClick={() => {
                  setLiveToast(null);
                  navigateTo('documents', liveToast.spjId);
                }}
                className="mt-2 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Lihat Dokumen ({liveToast.nomorKuitansi})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label="Tutup notifikasi"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
