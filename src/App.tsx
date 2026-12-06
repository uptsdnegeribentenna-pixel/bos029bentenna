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
import { OfflineIndicator } from './components/OfflineIndicator';
import { OverviewDashboard } from './components/OverviewDashboard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SchoolSettings } from './components/SchoolSettings';
import { SignaturePadModal } from './components/SignaturePadModal';
import { SpjDocumentPreview } from './components/SpjDocumentPreview';
import { TransactionsLedger } from './components/TransactionsLedger';
import { createInitialAppState, defaultSchoolProfile } from './data/seedData';
import { isApiUnavailableError, safeParseJsonResponse } from './utils/httpUtils';
import {
  loadFromLocalDb,
  saveToLocalDb,
  type LocalDbSaveInfo,
} from './utils/localDatabase';
import {
  applyClearAllDataToState,
  applyCreateTransactionToState,
  applyDeleteTransactionToState,
  applyGenerateAllSpjToState,
  applyGenerateSpjToState,
  applyImportCommitToState,
  applySavePdfArchiveToState,
  applySaveSchoolToState,
  applySignSpjToState,
  applyUpdateTransactionToState,
  loadLocalState,
  saveLocalState,
} from './utils/localBosStore';
import type { TransactionUpdateInput } from './utils/bosLogic';
import type {
  BkuTransaction,
  BosAppState,
  FakturFormat,
  JenisBelanja,
  RapbsItem,
  SchoolProfile,
  SpjDocumentPackage,
  SpjLineItem,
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

  const [serverAvailable, setServerAvailable] = useState(true);
  const [dbSaveInfo, setDbSaveInfo] = useState<LocalDbSaveInfo | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const stateRef = useRef<BosAppState>(createInitialAppState());

  const applyAppState = useCallback((next: BosAppState) => {
    stateRef.current = next;
    setSchool(next.school);
    setRapbs(next.rapbs);
    setTransactions(next.transactions);
    setSpjPackages(next.spjPackages);
    setNotifications(next.notifications);
    setSelectedSpjId((prev) =>
      prev && next.spjPackages.some((s) => s.id === prev)
        ? prev
        : next.spjPackages[0]?.id || null
    );
    saveLocalState(next);
    void saveToLocalDb(next).then(setDbSaveInfo);
  }, []);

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
      if (!resp.ok) {
        setServerAvailable(false);
        const local = await loadFromLocalDb();
        applyAppState(local.state);
        return;
      }
      const data = await resp.json();
      setServerAvailable(true);
      const next: BosAppState = {
        school: data.school || stateRef.current.school,
        rapbs: Array.isArray(data.rapbs) ? data.rapbs : [],
        transactions: Array.isArray(data.transactions) ? data.transactions : [],
        spjPackages: Array.isArray(data.spjPackages) ? data.spjPackages : [],
        notifications: Array.isArray(data.notifications) ? data.notifications : [],
        activeRole: stateRef.current.activeRole,
      };
      applyAppState(next);
    } catch {
      setServerAvailable(false);
      const local = await loadFromLocalDb();
      applyAppState(local.state);
    } finally {
      setLoading(false);
    }
  }, [applyAppState]);

  useEffect(() => {
    fetchInitialState();
  }, [fetchInitialState]);

  useEffect(() => {
    if (!serverAvailable) return;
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
            applyAppState({
              school: msg.payload.school,
              rapbs: msg.payload.rapbs,
              transactions: msg.payload.transactions,
              spjPackages: msg.payload.spjPackages,
              notifications: msg.payload.notifications,
              activeRole: stateRef.current.activeRole,
            });
            setLoading(false);
          } else if (msg.event === 'state:sync') {
            applyAppState({
              school: msg.payload.school || stateRef.current.school,
              rapbs: msg.payload.rapbs || stateRef.current.rapbs,
              transactions: msg.payload.transactions || stateRef.current.transactions,
              spjPackages: msg.payload.spjPackages || stateRef.current.spjPackages,
              notifications: stateRef.current.notifications,
              activeRole: stateRef.current.activeRole,
            });
          } else if (msg.event === 'school:updated') {
            applyAppState({ ...stateRef.current, school: msg.payload });
          } else if (msg.event === 'spj:list') {
            applyAppState({ ...stateRef.current, spjPackages: msg.payload });
          } else if (msg.event === 'spj:updated') {
            const updated = msg.payload as SpjDocumentPackage;
            const exists = stateRef.current.spjPackages.some((s) => s.id === updated.id);
            const spjPackages = exists
              ? stateRef.current.spjPackages.map((s) => (s.id === updated.id ? updated : s))
              : [updated, ...stateRef.current.spjPackages];
            applyAppState({ ...stateRef.current, spjPackages });
          } else if (msg.event === 'notification:new') {
            const notif = msg.payload as VerificationNotification;
            const notifications = stateRef.current.notifications.some((n) => n.id === notif.id)
              ? stateRef.current.notifications
              : [notif, ...stateRef.current.notifications].slice(0, 50);
            applyAppState({ ...stateRef.current, notifications });
            showToast(notif);
          } else if (msg.event === 'notifications:sync') {
            applyAppState({ ...stateRef.current, notifications: msg.payload });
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
  }, [serverAvailable, showToast, applyAppState]);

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
    fakturFormat?: FakturFormat;
    items?: SpjLineItem[];
    autoCreateSpj: boolean;
    nomorNotaPesanan?: string;
    tanggalNotaPesanan?: string;
    nomorFaktur?: string;
    tanggalFaktur?: string;
    nomorBast?: string;
    tanggalBast?: string;
    tanggalLunasBayar?: string;
  }) => {
    if (serverAvailable) {
      try {
        const resp = await fetch('/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await safeParseJsonResponse<{ spjPackage?: { id: string } }>(resp);
        if (data.spjPackage) {
          setSelectedSpjId(data.spjPackage.id);
        }
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    const res = applyCreateTransactionToState(stateRef.current, payload);
    applyAppState(res.nextState);
    if (res.spjPackage) setSelectedSpjId(res.spjPackage.id);
    if (res.notification) showToast(res.notification);
  };

  const handleUpdateTransaction = async (
    transactionId: string,
    payload: TransactionUpdateInput
  ) => {
    if (serverAvailable) {
      try {
        const resp = await fetch(`/api/transactions/${transactionId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    const res = applyUpdateTransactionToState(stateRef.current, transactionId, payload);
    applyAppState(res.nextState);
  };

  const handleDeleteTransaction = async (transactionId: string) => {
    if (serverAvailable) {
      try {
        const resp = await fetch(`/api/transactions/${transactionId}`, {
          method: 'DELETE',
        });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    applyAppState(applyDeleteTransactionToState(stateRef.current, transactionId));
  };

  const handleClearAllData = async (includeRapbs: boolean) => {
    if (serverAvailable) {
      try {
        const resp = await fetch(
          `/api/transactions?includeRapbs=${includeRapbs ? '1' : '0'}`,
          { method: 'DELETE' }
        );
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    const res = applyClearAllDataToState(stateRef.current, includeRapbs);
    applyAppState(res.nextState);
    showToast(res.notification);
  };

  const handleGenerateSpj = async (transactionId: string) => {
    if (serverAvailable) {
      try {
        const resp = await fetch('/api/spj/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transactionId }),
        });
        const data = await safeParseJsonResponse<{ spjPackage?: { id: string } }>(resp);
        await fetchInitialState();
        if (data.spjPackage?.id) {
          navigateTo('documents', data.spjPackage.id);
        }
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    const res = applyGenerateSpjToState(stateRef.current, transactionId);
    applyAppState(res.nextState);
    if (res.spjPackage) navigateTo('documents', res.spjPackage.id);
  };

  const handleGenerateAllSpj = async () => {
    if (serverAvailable) {
      try {
        const resp = await fetch('/api/spj/generate-all', { method: 'POST' });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    const res = applyGenerateAllSpjToState(stateRef.current);
    applyAppState(res.nextState);
  };

  const handleCommitImport = async (payload: {
    transactions: BkuTransaction[];
    rapbsItems: RapbsItem[];
    schoolPatch?: Partial<SchoolProfile>;
    autoGenerateSpj: boolean;
    replaceExisting?: boolean;
  }) => {
    if (serverAvailable) {
      try {
        const resp = await fetch('/api/import/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await safeParseJsonResponse<{
          school?: SchoolProfile;
          spjPackages?: SpjDocumentPackage[];
        }>(resp);
        if (data.school) {
          setSchool(data.school);
        }
        if (Array.isArray(data.spjPackages) && data.spjPackages.length > 0) {
          setSelectedSpjId(data.spjPackages[0].id);
        }
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    const res = applyImportCommitToState(stateRef.current, payload);
    applyAppState(res.nextState);
    if (res.addedSpjs.length > 0) {
      setSelectedSpjId(res.addedSpjs[0].id);
    }
    showToast(res.notification);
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
    if (serverAvailable) {
      try {
        const resp = await fetch(`/api/spj/${signingSpj.id}/sign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    const res = applySignSpjToState(stateRef.current, signingSpj.id, payload);
    applyAppState(res.nextState);
    if (res.notification) showToast(res.notification);
  };

  const handleSavePdfArchive = async (
    spjId: string,
    pdfBase64: string,
    fileName: string
  ) => {
    if (serverAvailable) {
      try {
        const resp = await fetch(`/api/spj/${spjId}/save-pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pdfBase64, fileName }),
        });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    applyAppState(applySavePdfArchiveToState(stateRef.current, spjId));
  };

  const handleSaveSchool = async (updated: SchoolProfile) => {
    if (serverAvailable) {
      try {
        const resp = await fetch('/api/school', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated),
        });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    applyAppState(applySaveSchoolToState(stateRef.current, updated));
  };

  const handleResetDemo = async () => {
    if (serverAvailable) {
      try {
        const resp = await fetch('/api/reset-demo', { method: 'POST' });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    applyAppState(createInitialAppState());
  };

  const handleRestoreDatabase = async (restored: BosAppState) => {
    if (serverAvailable) {
      try {
        const resp = await fetch('/api/state/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(restored),
        });
        await safeParseJsonResponse(resp);
        await fetchInitialState();
        return;
      } catch (err) {
        if (!isApiUnavailableError(err)) throw err;
        setServerAvailable(false);
      }
    }
    applyAppState(restored);
  };

  const handleMarkAllNotificationsRead = async () => {
    const nextNotifications = stateRef.current.notifications.map((n) => ({ ...n, read: true }));
    applyAppState({ ...stateRef.current, notifications: nextNotifications });
    try {
      await fetch('/api/notifications/read-all', { method: 'POST' });
    } catch {
      // Local state already updated
    }
  };

  const handleSelectNotification = async (notif: VerificationNotification) => {
    if (!notif.read) {
      const nextNotifications = stateRef.current.notifications.map((n) =>
        n.id === notif.id ? { ...n, read: true } : n
      );
      applyAppState({ ...stateRef.current, notifications: nextNotifications });
      try {
        await fetch(`/api/notifications/${notif.id}/read`, { method: 'POST' });
      } catch {
        // Local state already updated
      }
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
              <PWAInstallButton compact />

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
                      onUpdateTransaction={handleUpdateTransaction}
                      onDeleteTransaction={handleDeleteTransaction}
                      onClearAllData={handleClearAllData}
                      onGenerateSpj={handleGenerateSpj}
                      onGenerateAllSpj={handleGenerateAllSpj}
                      onOpenSpjDocument={(spjId) => navigateTo('documents', spjId)}
                      onSavePdfArchive={handleSavePdfArchive}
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
                      appState={{
                        school,
                        rapbs,
                        transactions,
                        spjPackages,
                        notifications,
                        activeRole,
                      }}
                      dbSaveInfo={dbSaveInfo}
                      onSaveSchool={handleSaveSchool}
                      onResetDemo={handleResetDemo}
                      onRestoreDatabase={handleRestoreDatabase}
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

      <OfflineIndicator />
    </div>
  );
}
