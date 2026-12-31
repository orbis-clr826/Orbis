import {useCallback, useEffect, useMemo, useState} from 'react';
import {collection, getDocs, limit, query} from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import {db} from '../lib/firebase';
import {
  ALL_NETWORKS,
  ALL_P2P_ASSETS,
  DEFAULT_FEATURED_FEE_USD,
  DEFAULT_FEE_BPS,
} from '../config/networks';
import {
  adminCancelOffer,
  adminSavePlatformConfig,
  adminSetUserSuspended,
  adminUpdateReport,
} from '../lib/p2p';
import {NETWORK_META, shortenAddress} from '../lib/wallets';
import {formatCrypto, formatRate, formatTimestamp} from '../lib/format';
import type {
  P2pAssetSymbol,
  P2pOfferDoc,
  PlatformConfigDoc,
  PublicProfileDoc,
  ReportDoc,
  WalletNetwork,
} from '../types';

interface AdminViewProps {
  isAdmin: boolean;
  offers: P2pOfferDoc[];
  platformConfig: PlatformConfigDoc | null;
}

type AdminTab = 'resumen' | 'usuarios' | 'ofertas' | 'reportes' | 'config';

export function AdminView({isAdmin, offers, platformConfig}: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('resumen');
  const [users, setUsers] = useState<PublicProfileDoc[]>([]);
  const [reports, setReports] = useState<ReportDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [offerFilter, setOfferFilter] = useState<'all' | 'open' | 'escrow_pending' | 'disputed' | 'suspicious'>('all');
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  // Config form state
  const [feeBps, setFeeBps] = useState<number>(platformConfig?.feeBps ?? DEFAULT_FEE_BPS);
  const [featuredFeeUsd, setFeaturedFeeUsd] = useState<number>(
    platformConfig?.featuredFeeUsd ?? DEFAULT_FEATURED_FEE_USD
  );
  const [enabledNetworks, setEnabledNetworks] = useState<WalletNetwork[]>(
    platformConfig?.enabledNetworks ?? [...ALL_NETWORKS]
  );
  const [enabledAssets, setEnabledAssets] = useState<P2pAssetSymbol[]>(
    platformConfig?.enabledAssets ?? [...ALL_P2P_ASSETS]
  );
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    if (!platformConfig) return;
    setFeeBps(platformConfig.feeBps);
    setFeaturedFeeUsd(platformConfig.featuredFeeUsd);
    setEnabledNetworks(platformConfig.enabledNetworks);
    setEnabledAssets(platformConfig.enabledAssets);
  }, [platformConfig]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [profilesSnap, reportsSnap] = await Promise.all([
        getDocs(query(collection(db, 'publicProfiles'), limit(100))),
        getDocs(query(collection(db, 'reports'), limit(100))),
      ]);
      setUsers(
        profilesSnap.docs
          .map((d) => d.data() as PublicProfileDoc)
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      );
      setReports(
        reportsSnap.docs
          .map((d) => d.data() as ReportDoc)
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      );
    } catch {
      setFeedback({kind: 'err', text: 'No se pudieron cargar los datos administrativos.'});
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        (u.country || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredOffers = useMemo(() => {
    return offers.filter((o) => {
      if (offerFilter === 'suspicious') return o.suspiciousFlag;
      if (offerFilter !== 'all') return o.status === offerFilter;
      return true;
    });
  }, [offers, offerFilter]);

  const stats = useMemo(() => {
    return {
      totalUsers: users.length,
      suspendedUsers: users.filter((u) => u.isSuspended).length,
      totalOffers: offers.length,
      openOffers: offers.filter((o) => o.status === 'open').length,
      pendingOffers: offers.filter((o) => o.status === 'escrow_pending').length,
      disputedOffers: offers.filter((o) => o.status === 'disputed').length,
      completedOffers: offers.filter((o) => o.status === 'completed').length,
      suspiciousOffers: offers.filter((o) => o.suspiciousFlag && o.status !== 'cancelled').length,
      openReports: reports.filter((r) => r.status === 'open').length,
    };
  }, [users, offers, reports]);

  if (!isAdmin) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-500 mb-3" />
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Acceso restringido
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Esta sección es exclusiva para cuentas administradoras verificadas de Orbis.
        </p>
      </section>
    );
  }

  const handleToggleSuspend = async (u: PublicProfileDoc) => {
    setBusyId(u.uid);
    setFeedback(null);
    try {
      const next = !u.isSuspended;
      await adminSetUserSuspended(u.uid, next);
      setUsers((prev) => prev.map((row) => (row.uid === u.uid ? {...row, isSuspended: next} : row)));
      setFeedback({
        kind: 'ok',
        text: next ? `Cuenta de ${u.displayName} suspendida.` : `Cuenta de ${u.displayName} reactivada.`,
      });
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo actualizar el estado del usuario.'});
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelOffer = async (offerId: string) => {
    setBusyId(offerId);
    setFeedback(null);
    try {
      await adminCancelOffer(offerId);
      setFeedback({kind: 'ok', text: 'Publicación cancelada por administración.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo cancelar la publicación.'});
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (report: ReportDoc, status: 'resolved' | 'dismissed') => {
    setBusyId(report.reportId);
    setFeedback(null);
    try {
      const note = reportNotes[report.reportId] ?? report.adminNote ?? '';
      await adminUpdateReport(report.reportId, status, note);
      setReports((prev) =>
        prev.map((r) => (r.reportId === report.reportId ? {...r, status, adminNote: note} : r))
      );
      setFeedback({
        kind: 'ok',
        text: status === 'resolved' ? 'Denuncia marcada como resuelta.' : 'Denuncia desestimada.',
      });
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo actualizar la denuncia.'});
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleNetwork = (net: WalletNetwork) => {
    setEnabledNetworks((prev) => {
      if (prev.includes(net)) {
        return prev.length > 1 ? prev.filter((n) => n !== net) : prev;
      }
      return [...prev, net];
    });
  };

  const handleToggleAsset = (sym: P2pAssetSymbol) => {
    setEnabledAssets((prev) => {
      if (prev.includes(sym)) {
        return prev.length > 1 ? prev.filter((s) => s !== sym) : prev;
      }
      return [...prev, sym];
    });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setFeedback(null);
    try {
      await adminSavePlatformConfig({
        feeBps,
        featuredFeeUsd,
        enabledNetworks,
        enabledAssets,
      });
      setFeedback({kind: 'ok', text: 'Configuración de la plataforma guardada correctamente.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo guardar la configuración.'});
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-blue-700 dark:text-blue-400" />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Panel administrativo
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Supervisión de usuarios, ofertas sospechosas, denuncias, redes compatibles y comisiones.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAdminData()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar datos
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800 gap-6">
        {(
          [
            {id: 'resumen', label: 'Resumen'},
            {id: 'usuarios', label: `Usuarios (${stats.totalUsers})`},
            {id: 'ofertas', label: `Ofertas (${stats.totalOffers})`},
            {id: 'reportes', label: `Reportes (${stats.openReports} abiertos)`},
            {id: 'config', label: 'Configuración'},
          ] as {id: AdminTab; label: string}[]
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative pb-3 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-700 dark:bg-blue-500" />
              )}
            </button>
          );
        })}
      </div>

      {tab === 'resumen' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Usuarios registrados</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                {stats.totalUsers}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats.suspendedUsers} suspendidos
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ofertas P2P</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                {stats.openOffers}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats.pendingOffers} verificando · {stats.completedOffers} completadas
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Alertas de seguridad</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-amber-700 dark:text-amber-400">
                {stats.suspiciousOffers + stats.disputedOffers}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats.suspiciousOffers} sospechosas · {stats.disputedOffers} disputas
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Comisión actual</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                {((platformConfig?.feeBps ?? DEFAULT_FEE_BPS) / 100).toFixed(2)}%
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Destacado: ${platformConfig?.featuredFeeUsd ?? DEFAULT_FEATURED_FEE_USD} USD
              </p>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Ofertas marcadas como sospechosas o en disputa
              </h2>
              <button
                type="button"
                onClick={() => {
                  setOfferFilter('suspicious');
                  setTab('ofertas');
                }}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Ver todas
              </button>
            </div>
            {offers.filter((o) => o.suspiciousFlag || o.status === 'disputed').length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No hay alertas activas en este momento.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {offers
                  .filter((o) => o.suspiciousFlag || o.status === 'disputed')
                  .slice(0, 8)
                  .map((o) => (
                    <div key={o.offerId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 font-mono">
                          {formatCrypto(o.offerAmount, o.offerSymbol)} {o.offerSymbol} →{' '}
                          {formatCrypto(o.wantAmount, o.wantSymbol)} {o.wantSymbol}
                        </p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                          {o.creatorLabel} · {o.status === 'disputed' ? 'Disputa abierta' : o.suspiciousReason || 'Desviación elevada respecto al mercado'}
                        </p>
                      </div>
                      {o.status !== 'cancelled' && o.status !== 'completed' && (
                        <button
                          type="button"
                          disabled={busyId === o.offerId}
                          onClick={() => void handleCancelOffer(o.offerId)}
                          className="rounded-lg border border-rose-200 dark:border-rose-900 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          Cancelar oferta
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'usuarios' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Gestión de usuarios
            </h2>
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Buscar por nombre, país o ID…"
              className="w-full sm:w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Usuario</th>
                  <th className="py-3 px-4 hidden md:table-cell">País</th>
                  <th className="py-3 px-4 text-right">Operaciones</th>
                  <th className="py-3 px-4 text-right">Reputación</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      No se encontraron usuarios.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const avg = u.ratingCount > 0 ? (u.ratingSum / u.ratingCount).toFixed(1) : '—';
                    return (
                      <tr key={u.uid}>
                        <td className="py-3.5 px-5">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {u.displayName}
                          </p>
                          <p className="text-xs font-mono text-slate-500">{shortenAddress(u.uid, 6, 4)}</p>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 hidden md:table-cell">
                          {u.country || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                          {u.completedTrades}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                          {avg} ({u.ratingCount})
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium">
                          <span className={u.isSuspended ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                            {u.isSuspended ? 'Suspendida' : 'Activa'}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            disabled={busyId === u.uid}
                            onClick={() => void handleToggleSuspend(u)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${
                              u.isSuspended
                                ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                : 'border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                            }`}
                          >
                            {u.isSuspended ? 'Reactivar' : 'Suspender'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'ofertas' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
            {(
              [
                {id: 'all', label: 'Todas'},
                {id: 'open', label: 'Abiertas'},
                {id: 'escrow_pending', label: 'En verificación'},
                {id: 'disputed', label: 'En disputa'},
                {id: 'suspicious', label: 'Sospechosas'},
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOfferFilter(f.id)}
                className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                  offerFilter === f.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredOffers.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No hay ofertas en esta categoría.
              </div>
            ) : (
              filteredOffers.map((o) => (
                <div key={o.offerId} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
                      {formatCrypto(o.offerAmount, o.offerSymbol)} {o.offerSymbol} ({NETWORK_META[o.offerNetwork].shortLabel}) →{' '}
                      {formatCrypto(o.wantAmount, o.wantSymbol)} {o.wantSymbol} ({NETWORK_META[o.wantNetwork].shortLabel})
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {o.creatorLabel} · Tasa {formatRate(o.exchangeRate)} · Comisión {(o.feeBps / 100).toFixed(2)}% ·{' '}
                      {formatTimestamp(o.createdAt)} · Estado: {o.status}
                    </p>
                    {o.suspiciousFlag && (
                      <p className="mt-1 text-xs text-amber-700 dark:text-amber-400 font-medium">
                        Alerta: {o.suspiciousReason || 'Desviación de precio detectada'}
                      </p>
                    )}
                  </div>
                  {o.status !== 'cancelled' && o.status !== 'completed' && (
                    <button
                      type="button"
                      disabled={busyId === o.offerId}
                      onClick={() => void handleCancelOffer(o.offerId)}
                      className="rounded-lg border border-rose-200 dark:border-rose-900 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'reportes' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Denuncias y reportes
            </h2>
          </div>
          {reports.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No hay denuncias registradas.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {reports.map((r) => (
                <div key={r.reportId} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {r.reason}{' '}
                        <span className="font-normal text-xs text-slate-500">
                          · {r.targetType === 'offer' ? 'Oferta' : 'Usuario'} ({shortenAddress(r.targetId, 6, 4)})
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Reportado por {r.reporterLabel} · {formatTimestamp(r.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        r.status === 'open'
                          ? 'text-amber-700 dark:text-amber-400'
                          : r.status === 'resolved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {r.status === 'open' ? 'Abierto' : r.status === 'resolved' ? 'Resuelto' : 'Desestimado'}
                    </span>
                  </div>
                  {r.details && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {r.details}
                    </p>
                  )}
                  {r.status === 'open' && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={300}
                        placeholder="Nota interna de resolución (opcional)"
                        value={reportNotes[r.reportId] ?? ''}
                        onChange={(e) =>
                          setReportNotes((prev) => ({...prev, [r.reportId]: e.target.value}))
                        }
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === r.reportId}
                          onClick={() => void handleResolveReport(r, 'resolved')}
                          className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                        >
                          Resolver
                        </button>
                        <button
                          type="button"
                          disabled={busyId === r.reportId}
                          onClick={() => void handleResolveReport(r, 'dismissed')}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        >
                          Desestimar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'config' && (
        <form
          onSubmit={(e) => void handleSaveConfig(e)}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-w-2xl space-y-6"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Comisiones y modelo de negocio
            </h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Comisión por intercambio (puntos básicos, máx 500)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={feeBps}
                  onChange={(e) => setFeeBps(Math.max(0, Math.min(500, Number(e.target.value) || 0)))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                />
                <p className="mt-1 text-xs text-slate-500">Equivale a {(feeBps / 100).toFixed(2)}%</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tarifa publicación destacada (USD)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.5"
                  value={featuredFeeUsd}
                  onChange={(e) =>
                    setFeaturedFeeUsd(Math.max(0, Math.min(500, Number(e.target.value) || 0)))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Redes blockchain habilitadas
            </h3>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {ALL_NETWORKS.map((net) => {
                const checked = enabledNetworks.includes(net);
                return (
                  <label
                    key={net}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      checked
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-900 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleNetwork(net)}
                      className="rounded border-slate-300"
                    />
                    {NETWORK_META[net].label}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Monedas habilitadas en mercado P2P
            </h3>
            <div className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {ALL_P2P_ASSETS.map((sym) => {
                const checked = enabledAssets.includes(sym);
                return (
                  <label
                    key={sym}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-mono font-semibold cursor-pointer ${
                      checked
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-900 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleAsset(sym)}
                      className="rounded border-slate-300"
                    />
                    {sym}
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {savingConfig && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar configuración
          </button>
        </form>
      )}
    </div>
  );
}
