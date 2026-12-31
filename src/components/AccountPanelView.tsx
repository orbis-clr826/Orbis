import {useEffect, useMemo, useState} from 'react';
import {sendEmailVerification, type User} from 'firebase/auth';
import {collection, getDocs, limit, query} from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Loader2,
  Mail,
  Star,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import {db} from '../lib/firebase';
import {toggleBlockedUser, updateAccountProfile} from '../lib/p2p';
import {NETWORK_META, shortenAddress} from '../lib/wallets';
import {formatCrypto, formatRate, formatTimestamp} from '../lib/format';
import type {
  AssetSymbol,
  ConnectedWalletDoc,
  FiatCurrency,
  LimitOrderDoc,
  MarketPrice,
  P2pOfferDoc,
  P2pOfferStatus,
  PublicProfileDoc,
  ReviewDoc,
  TransactionDoc,
  UserProfile,
} from '../types';
import {CoinIcon} from './CoinIcon';
import {PortfolioView} from './PortfolioView';
import {HistoryView} from './HistoryView';

interface AccountPanelViewProps {
  user: User | null;
  userProfile: UserProfile | null;
  publicProfiles: Record<string, PublicProfileDoc>;
  prices: MarketPrice[];
  balances: Record<AssetSymbol, number>;
  transactions: TransactionDoc[];
  orders: LimitOrderDoc[];
  wallets: ConnectedWalletDoc[];
  p2pOffers: P2pOfferDoc[];
  currency: FiatCurrency;
  eurRate: number;
  blockedUserIds: string[];
  onBlockedUsersChange: (next: string[]) => void;
  onRequireAuth: () => void;
  onTradeAsset: (symbol: AssetSymbol) => void;
  onOpenP2pMarket: () => void;
  onOpenWalletsView: () => void;
}

type PanelSubTab = 'resumen' | 'portafolio' | 'historial' | 'reputacion' | 'cuenta';

const STATUS_LABELS: Record<P2pOfferStatus, string> = {
  open: 'Abierta',
  escrow_pending: 'Verificando en cadena',
  completed: 'Completada',
  cancelled: 'Cancelada',
  disputed: 'En disputa',
};

export function AccountPanelView({
  user,
  userProfile,
  publicProfiles,
  prices,
  balances,
  transactions,
  orders,
  wallets,
  p2pOffers,
  currency,
  eurRate,
  blockedUserIds,
  onBlockedUsersChange,
  onRequireAuth,
  onTradeAsset,
  onOpenP2pMarket,
  onOpenWalletsView,
}: AccountPanelViewProps) {
  const [subTab, setSubTab] = useState<PanelSubTab>('resumen');
  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [country, setCountry] = useState('');
  const [bio, setBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [busyUnblockId, setBusyUnblockId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  const uid = user?.uid ?? null;

  useEffect(() => {
    setDisplayName(userProfile?.displayName || user?.displayName || user?.email?.split('@')[0] || '');
    setCountry(userProfile?.country || '');
    setBio(userProfile?.bio || '');
  }, [userProfile?.displayName, userProfile?.country, userProfile?.bio, user?.displayName, user?.email]);

  useEffect(() => {
    if (!uid) {
      setReviews([]);
      return;
    }
    let cancelled = false;
    setLoadingReviews(true);
    getDocs(query(collection(db, 'users', uid, 'reviews'), limit(30)))
      .then((snap) => {
        if (cancelled) return;
        const rows = snap.docs
          .map((d) => d.data() as ReviewDoc)
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setReviews(rows);
      })
      .catch(() => {
        if (!cancelled) setReviews([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingReviews(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const myCreatedOffers = useMemo(
    () => (uid ? p2pOffers.filter((o) => o.creatorId === uid) : []),
    [p2pOffers, uid]
  );
  const myAcceptedOffers = useMemo(
    () => (uid ? p2pOffers.filter((o) => o.counterpartyId === uid && o.creatorId !== uid) : []),
    [p2pOffers, uid]
  );
  const allMyTrades = useMemo(() => {
    if (!uid) return [];
    return p2pOffers
      .filter((o) => o.creatorId === uid || o.counterpartyId === uid)
      .sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12));
  }, [p2pOffers, uid]);

  const pendingCount = useMemo(
    () => allMyTrades.filter((o) => o.status === 'escrow_pending' || o.status === 'disputed').length,
    [allMyTrades]
  );
  const completedCount = useMemo(
    () => allMyTrades.filter((o) => o.status === 'completed').length,
    [allMyTrades]
  );

  const myPublicProfile = uid ? publicProfiles[uid] : undefined;
  const avgRating =
    myPublicProfile && myPublicProfile.ratingCount > 0
      ? myPublicProfile.ratingSum / myPublicProfile.ratingCount
      : reviews.length > 0
        ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length
        : 0;
  const ratingCount = myPublicProfile?.ratingCount ?? reviews.length;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    setFeedback(null);
    setSavingProfile(true);
    try {
      await updateAccountProfile({
        uid,
        displayName,
        country,
        bio,
      });
      setFeedback({kind: 'ok', text: 'Tu perfil público y preferencias se actualizaron correctamente.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo guardar tu perfil. Intenta nuevamente.'});
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setFeedback(null);
    setSendingVerification(true);
    try {
      await sendEmailVerification(user);
      setFeedback({
        kind: 'ok',
        text: 'Enviamos un nuevo correo de verificación. Revisa tu bandeja de entrada o carpeta de spam.',
      });
    } catch {
      setFeedback({
        kind: 'err',
        text: 'No se pudo enviar el correo en este momento. Espera unos minutos e intenta de nuevo.',
      });
    } finally {
      setSendingVerification(false);
    }
  };

  const handleUnblock = async (targetUid: string) => {
    if (!uid) return;
    setBusyUnblockId(targetUid);
    setFeedback(null);
    try {
      const next = await toggleBlockedUser(uid, blockedUserIds, targetUid);
      onBlockedUsersChange(next);
      setFeedback({kind: 'ok', text: 'Usuario desbloqueado.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo actualizar tu lista de bloqueos.'});
    } finally {
      setBusyUnblockId(null);
    }
  };

  if (!user) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-2xl mx-auto">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400">
          <UserIcon className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Panel personal
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
          Inicia sesión para gestionar tus ofertas P2P, verificar tus intercambios pendientes, revisar tu reputación y consultar tu portafolio virtual.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-6 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 px-6 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          Iniciar sesión
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            Mi panel
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {userProfile?.displayName || user.displayName || user.email} · {wallets.length}{' '}
            {wallets.length === 1 ? 'billetera vinculada' : 'billeteras vinculadas'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenWalletsView}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Wallet className="h-3.5 w-3.5" />
            Billeteras
          </button>
          <button
            type="button"
            onClick={onOpenP2pMarket}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Ir al mercado P2P
          </button>
        </div>
      </div>

      {/* Email verification reminder */}
      {!user.emailVerified && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <Mail className="h-4 w-4 shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed">
              Tu correo electrónico aún no está verificado. Verifícalo para publicar o aceptar operaciones P2P y proteger tu cuenta.
            </p>
          </div>
          <button
            type="button"
            disabled={sendingVerification}
            onClick={() => void handleResendVerification()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {sendingVerification && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Reenviar correo de verificación
          </button>
        </div>
      )}

      {userProfile?.isSuspended && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Tu cuenta se encuentra temporalmente restringida por administración. Contacta al equipo de soporte si consideras que se trata de un error.
          </p>
        </div>
      )}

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
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800 gap-6">
        {(
          [
            {id: 'resumen', label: 'Resumen P2P'},
            {id: 'portafolio', label: 'Portafolio virtual'},
            {id: 'historial', label: 'Historial'},
            {id: 'reputacion', label: `Reputación (${ratingCount})`},
            {id: 'cuenta', label: 'Cuenta'},
          ] as {id: PanelSubTab; label: string}[]
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`relative pb-3 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-700 dark:bg-blue-500" />
              )}
            </button>
          );
        })}
      </div>

      {subTab === 'resumen' && (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ofertas publicadas</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                {myCreatedOffers.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Aceptadas por mí</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                {myAcceptedOffers.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Pendientes / disputa</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-amber-700 dark:text-amber-400">
                {pendingCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Completados · Reputación</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
                {completedCount}{' '}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                  · {ratingCount > 0 ? `${avgRating.toFixed(1)}★` : 'Sin votos'}
                </span>
              </p>
            </div>
          </div>

          {/* All my P2P trades */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Mis operaciones P2P
              </h2>
              <button
                type="button"
                onClick={onOpenP2pMarket}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Abrir y verificar en Mercado P2P
              </button>
            </div>

            {allMyTrades.length === 0 ? (
              <div className="py-10 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Aún no participas en ninguna oferta P2P. Publica una oferta o acepta una existente desde el mercado.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {allMyTrades.map((offer) => {
                  const isCreator = offer.creatorId === uid;
                  return (
                    <div
                      key={offer.offerId}
                      className="p-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                          <span className="inline-flex items-center gap-1.5">
                            <CoinIcon symbol={offer.offerSymbol} size={18} />
                            {formatCrypto(offer.offerAmount, offer.offerSymbol)} {offer.offerSymbol}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          <span className="inline-flex items-center gap-1.5">
                            <CoinIcon symbol={offer.wantSymbol} size={18} />
                            {formatCrypto(offer.wantAmount, offer.wantSymbol)} {offer.wantSymbol}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {isCreator ? 'Publicada por mí' : `Publicada por ${offer.creatorLabel}`} ·{' '}
                          {NETWORK_META[offer.offerNetwork].shortLabel} →{' '}
                          {NETWORK_META[offer.wantNetwork].shortLabel} · Tasa{' '}
                          <span className="font-mono">{formatRate(offer.exchangeRate)}</span> ·{' '}
                          {formatTimestamp(offer.createdAt)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                        <span
                          className={`font-medium ${
                            offer.status === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : offer.status === 'disputed'
                                ? 'text-rose-700 dark:text-rose-400'
                                : offer.status === 'escrow_pending'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : offer.status === 'open'
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {STATUS_LABELS[offer.status]}
                        </span>
                        <span className="text-slate-400 font-mono">
                          {offer.creatorTxVerified && offer.counterpartyTxVerified
                            ? '2/2 tx verificadas'
                            : offer.creatorTxVerified || offer.counterpartyTxVerified
                              ? '1/2 tx verificadas'
                              : '0/2 tx verificadas'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'portafolio' && (
        <PortfolioView
          prices={prices}
          balances={balances}
          currency={currency}
          eurRate={eurRate}
          userUid={uid}
          onRequireAuth={onRequireAuth}
          onTradeAsset={onTradeAsset}
        />
      )}

      {subTab === 'historial' && (
        <HistoryView
          transactions={transactions}
          orders={orders}
          prices={prices}
          currency={currency}
          eurRate={eurRate}
          userUid={uid}
          onRequireAuth={onRequireAuth}
        />
      )}

      {subTab === 'reputacion' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Calificaciones recibidas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Valoraciones verificadas tras completar intercambios P2P.
              </p>
            </div>
            <div className="flex items-center gap-1.5 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-white">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
              {ratingCount > 0 ? avgRating.toFixed(1) : '—'}
              <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
                ({ratingCount})
              </span>
            </div>
          </div>

          {loadingReviews ? (
            <div className="py-10 text-center text-sm text-slate-500">Cargando calificaciones…</div>
          ) : reviews.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Todavía no has recibido calificaciones. Al completar un intercambio P2P tu contraparte podrá valorarte.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {reviews.map((rev) => (
                <div key={rev.reviewId} className="px-6 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {rev.authorLabel}
                      </span>
                      <span className="font-mono text-xs text-amber-600 dark:text-amber-400">
                        {'★'.repeat(rev.rating)}
                        {'☆'.repeat(Math.max(0, 5 - rev.rating))}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {formatTimestamp(rev.createdAt)}
                    </span>
                  </div>
                  {rev.comment && (
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {rev.comment}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {subTab === 'cuenta' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Configuración de perfil público
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Correo asociado: <span className="font-mono text-slate-700 dark:text-slate-300">{user.email}</span> ·{' '}
              {user.emailVerified ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">Verificado</span>
              ) : (
                <span className="text-amber-700 dark:text-amber-400 font-medium">Pendiente de verificar</span>
              )}
            </p>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre o alias visible en el mercado
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  País / Región (opcional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="Ej. España, México, Colombia, Argentina"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Presentación y horarios preferidos (opcional)
                </label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Ej. Disponible de 9:00 a 20:00 UTC. Prefiero confirmaciones rápidas en red Polygon o BSC."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar cambios
              </button>
            </form>
          </section>

          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Usuarios bloqueados
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              No verás las ofertas publicadas por los usuarios que decidas bloquear.
            </p>

            {blockedUserIds.length === 0 ? (
              <div className="mt-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                <Ban className="mx-auto h-5 w-5 text-slate-400 mb-1.5" />
                No tienes ningún usuario bloqueado.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {blockedUserIds.map((blockedId) => {
                  const prof = publicProfiles[blockedId];
                  return (
                    <div key={blockedId} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {prof?.displayName || 'Usuario'}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {shortenAddress(blockedId, 6, 4)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyUnblockId === blockedId}
                        onClick={() => void handleUnblock(blockedId)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        Desbloquear
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
