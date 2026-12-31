import {useEffect, useMemo, useState} from 'react';
import {collection, limit, onSnapshot, query, where} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  ExternalLink,
  Flag,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import {db} from '../lib/firebase';
import {
  ALL_NETWORKS,
  ALL_P2P_ASSETS,
  DEFAULT_FEATURED_FEE_USD,
  DEFAULT_FEE_BPS,
} from '../config/networks';
import {
  acceptP2pOfferToEscrow,
  acceptProposal,
  cancelP2pOffer,
  disputeP2pOffer,
  publishP2pOffer,
  recordVerifiedTx,
  rejectProposal,
  submitProposal,
  submitReport,
  submitUserReview,
  toggleBlockedUser,
} from '../lib/p2p';
import {calculatePlatformFee, evaluateOfferRisk} from '../lib/risk';
import {
  defaultNetworkForSymbol,
  getExplorerTxUrl,
  NETWORK_META,
  sendDirectEvmTransfer,
  shortenAddress,
  validateAddress,
  verifyOnChainTransaction,
} from '../lib/wallets';
import {formatCrypto, formatFiat, formatRate, formatTimestamp} from '../lib/format';
import type {
  ConnectedWalletDoc,
  FiatCurrency,
  MarketPrice,
  P2pAssetSymbol,
  P2pOfferDoc,
  P2pOfferStatus,
  PlatformConfigDoc,
  ProposalDoc,
  PublicProfileDoc,
  WalletNetwork,
} from '../types';
import {CoinIcon} from './CoinIcon';

interface P2pMarketViewProps {
  offers: P2pOfferDoc[];
  publicProfiles: Record<string, PublicProfileDoc>;
  wallets: ConnectedWalletDoc[];
  prices: MarketPrice[];
  currency: FiatCurrency;
  eurRate: number;
  platformConfig: PlatformConfigDoc | null;
  userUid: string | null;
  userDisplayName: string;
  userEmailVerified: boolean;
  blockedUserIds: string[];
  onBlockedUsersChange: (next: string[]) => void;
  onRequireAuth: () => void;
  onOpenConnectWallet: () => void;
}

const STATUS_LABELS: Record<P2pOfferStatus, string> = {
  open: 'Abierta',
  escrow_pending: 'Verificando en cadena',
  completed: 'Completada',
  cancelled: 'Cancelada',
  disputed: 'En disputa',
};

export function P2pMarketView({
  offers,
  publicProfiles,
  wallets,
  prices,
  currency,
  eurRate,
  platformConfig,
  userUid,
  userDisplayName,
  userEmailVerified,
  blockedUserIds,
  onBlockedUsersChange,
  onRequireAuth,
  onOpenConnectWallet,
}: P2pMarketViewProps) {
  const [search, setSearch] = useState('');
  const [networkFilter, setNetworkFilter] = useState<'all' | WalletNetwork>('all');
  const [assetFilter, setAssetFilter] = useState<'all' | P2pAssetSymbol>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | P2pOfferStatus>('all');
  const [featuredOnly, setFeaturedOnly] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [offerSymbol, setOfferSymbol] = useState<P2pAssetSymbol>('ETH');
  const [offerNetwork, setOfferNetwork] = useState<WalletNetwork>('ethereum');
  const [offerAmount, setOfferAmount] = useState('0.25');
  const [creatorWallet, setCreatorWallet] = useState('');
  const [wantSymbol, setWantSymbol] = useState<P2pAssetSymbol>('USDC');
  const [wantNetwork, setWantNetwork] = useState<WalletNetwork>('ethereum');
  const [wantAmount, setWantAmount] = useState('820');
  const [creatorReceiveWallet, setCreatorReceiveWallet] = useState('');
  const [terms, setTerms] = useState('Transferencia directa on-chain tras confirmar ambas partes.');
  const [isFeatured, setIsFeatured] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Active modals
  const [acceptOffer, setAcceptOffer] = useState<P2pOfferDoc | null>(null);
  const [acceptWallet, setAcceptWallet] = useState('');
  const [acceptReceiveWallet, setAcceptReceiveWallet] = useState('');

  const [proposalOffer, setProposalOffer] = useState<P2pOfferDoc | null>(null);
  const [proposalWantAmount, setProposalWantAmount] = useState('');
  const [proposalWallet, setProposalWallet] = useState('');
  const [proposalReceiveWallet, setProposalReceiveWallet] = useState('');
  const [proposalMsg, setProposalMsg] = useState('');

  const [detailOffer, setDetailOffer] = useState<P2pOfferDoc | null>(null);
  const [detailProposals, setDetailProposals] = useState<ProposalDoc[]>([]);
  const [txHashInput, setTxHashInput] = useState('');
  const [verifyingTx, setVerifyingTx] = useState(false);
  const [directSending, setDirectSending] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<{offer: P2pOfferDoc; targetUid: string; targetLabel: string} | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const [reportTarget, setReportTarget] = useState<{type: 'offer' | 'user'; id: string; label: string} | null>(null);
  const [reportReason, setReportReason] = useState('Precio sospechoso o posible fraude');
  const [reportDetails, setReportDetails] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  const feeBps = platformConfig?.feeBps ?? DEFAULT_FEE_BPS;
  const featuredFeeUsd = platformConfig?.featuredFeeUsd ?? DEFAULT_FEATURED_FEE_USD;
  const enabledNetworks = platformConfig?.enabledNetworks ?? ALL_NETWORKS;
  const enabledAssets = platformConfig?.enabledAssets ?? ALL_P2P_ASSETS;
  const fx = currency === 'EUR' ? eurRate : 1;

  const priceMap = useMemo(() => new Map(prices.map((p) => [p.symbol, p])), [prices]);

  // Keep detailOffer synced with latest Firestore snapshot
  useEffect(() => {
    if (!detailOffer) return;
    const latest = offers.find((o) => o.offerId === detailOffer.offerId);
    if (latest) setDetailOffer(latest);
  }, [offers, detailOffer]);

  // Subscribe to proposals when inspecting an offer owned by current user (or proposer)
  useEffect(() => {
    if (!detailOffer || !userUid) {
      setDetailProposals([]);
      return;
    }
    const isCreator = detailOffer.creatorId === userUid;
    const q = isCreator
      ? query(collection(db, 'p2pOffers', detailOffer.offerId, 'proposals'), limit(30))
      : query(
          collection(db, 'p2pOffers', detailOffer.offerId, 'proposals'),
          where('proposerId', '==', userUid),
          limit(10)
        );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as ProposalDoc)
          .sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12));
        setDetailProposals(list);
      },
      () => setDetailProposals([])
    );
    return unsub;
  }, [detailOffer, userUid]);

  const filteredOffers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return offers
      .filter((o) => !blockedUserIds.includes(o.creatorId))
      .filter((o) => {
        if (featuredOnly && !o.isFeatured) return false;
        if (networkFilter !== 'all' && o.offerNetwork !== networkFilter && o.wantNetwork !== networkFilter) return false;
        if (assetFilter !== 'all' && o.offerSymbol !== assetFilter && o.wantSymbol !== assetFilter) return false;
        if (statusFilter !== 'all' && o.status !== statusFilter) return false;
        if (!q) return true;
        return (
          o.offerSymbol.toLowerCase().includes(q) ||
          o.wantSymbol.toLowerCase().includes(q) ||
          o.creatorLabel.toLowerCase().includes(q) ||
          o.terms.toLowerCase().includes(q) ||
          NETWORK_META[o.offerNetwork].label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12);
      });
  }, [offers, blockedUserIds, featuredOnly, networkFilter, assetFilter, statusFilter, search]);

  const liveRiskPreview = useMemo(() => {
    const oa = parseFloat(offerAmount.replace(',', '.')) || 0;
    const wa = parseFloat(wantAmount.replace(',', '.')) || 0;
    return evaluateOfferRisk({offerSymbol, offerAmount: oa, wantSymbol, wantAmount: wa, prices});
  }, [offerSymbol, offerAmount, wantSymbol, wantAmount, prices]);

  const feePreview = useMemo(() => {
    const oa = parseFloat(offerAmount.replace(',', '.')) || 0;
    return calculatePlatformFee(oa, feeBps);
  }, [offerAmount, feeBps]);

  const requireVerifiedUser = (): boolean => {
    if (!userUid) {
      onRequireAuth();
      return false;
    }
    if (!userEmailVerified) {
      setFeedback({
        kind: 'err',
        text: 'Verifica tu correo electrónico antes de publicar o ejecutar operaciones P2P.',
      });
      return false;
    }
    return true;
  };

  const handlePublish = async () => {
    setFeedback(null);
    if (!requireVerifiedUser() || !userUid) return;

    const oa = parseFloat(offerAmount.replace(',', '.'));
    const wa = parseFloat(wantAmount.replace(',', '.'));
    const srcAddr = creatorWallet.trim() || wallets.find((w) => w.network === offerNetwork)?.address || '';
    const dstAddr = creatorReceiveWallet.trim() || wallets.find((w) => w.network === wantNetwork)?.address || '';

    if (offerSymbol === wantSymbol) {
      setFeedback({kind: 'err', text: 'Selecciona dos monedas distintas para el intercambio.'});
      return;
    }
    if (!Number.isFinite(oa) || oa <= 0 || !Number.isFinite(wa) || wa <= 0) {
      setFeedback({kind: 'err', text: 'Ingresa montos válidos mayores a cero.'});
      return;
    }
    if (!validateAddress(offerNetwork, srcAddr)) {
      setFeedback({kind: 'err', text: `Dirección de origen inválida para ${NETWORK_META[offerNetwork].label}.`});
      return;
    }
    if (!validateAddress(wantNetwork, dstAddr)) {
      setFeedback({kind: 'err', text: `Dirección de recepción inválida para ${NETWORK_META[wantNetwork].label}.`});
      return;
    }

    setPublishing(true);
    try {
      await publishP2pOffer({
        creatorId: userUid,
        creatorLabel: userDisplayName.split(/\s+/)[0] || 'Usuario',
        offerSymbol,
        offerAmount: oa,
        offerNetwork,
        creatorWallet: srcAddr,
        wantSymbol,
        wantAmount: wa,
        wantNetwork,
        creatorReceiveWallet: dstAddr,
        terms,
        feeBps,
        isFeatured,
        suspiciousFlag: liveRiskPreview.suspicious,
        suspiciousReason: liveRiskPreview.reason,
      });
      setCreateOpen(false);
      setFeedback({
        kind: 'ok',
        text: liveRiskPreview.suspicious
          ? 'Oferta publicada con aviso de desviación de precio para revisión.'
          : 'Tu oferta P2P ya está visible en el mercado global.',
      });
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo publicar la oferta. Verifica tus datos e intenta de nuevo.'});
    } finally {
      setPublishing(false);
    }
  };

  const handleConfirmAccept = async () => {
    if (!acceptOffer || !requireVerifiedUser() || !userUid) return;
    if (!validateAddress(acceptOffer.wantNetwork, acceptWallet.trim())) {
      setFeedback({kind: 'err', text: `Dirección de origen inválida para ${NETWORK_META[acceptOffer.wantNetwork].label}.`});
      return;
    }
    if (!validateAddress(acceptOffer.offerNetwork, acceptReceiveWallet.trim())) {
      setFeedback({kind: 'err', text: `Dirección de recepción inválida para ${NETWORK_META[acceptOffer.offerNetwork].label}.`});
      return;
    }

    setBusy(true);
    try {
      await acceptP2pOfferToEscrow({
        offerId: acceptOffer.offerId,
        counterpartyId: userUid,
        counterpartyLabel: userDisplayName.split(/\s+/)[0] || 'Usuario',
        counterpartyWallet: acceptWallet.trim(),
        counterpartyReceiveWallet: acceptReceiveWallet.trim(),
      });
      setDetailOffer({...acceptOffer, status: 'escrow_pending', counterpartyId: userUid});
      setAcceptOffer(null);
      setFeedback({kind: 'ok', text: 'Oferta aceptada. Ambas partes deben enviar y verificar su transacción en cadena.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo aceptar la oferta.'});
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProposal = async () => {
    if (!proposalOffer || !requireVerifiedUser() || !userUid) return;
    const amt = parseFloat(proposalWantAmount.replace(',', '.'));
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({kind: 'err', text: 'Ingresa una cantidad válida en tu contrapropuesta.'});
      return;
    }
    if (!validateAddress(proposalOffer.wantNetwork, proposalWallet.trim())) {
      setFeedback({kind: 'err', text: 'Dirección de origen inválida para tu propuesta.'});
      return;
    }
    if (!validateAddress(proposalOffer.offerNetwork, proposalReceiveWallet.trim())) {
      setFeedback({kind: 'err', text: 'Dirección de recepción inválida para tu propuesta.'});
      return;
    }

    setBusy(true);
    try {
      await submitProposal({
        offerId: proposalOffer.offerId,
        proposerId: userUid,
        proposerLabel: userDisplayName.split(/\s+/)[0] || 'Usuario',
        proposerWallet: proposalWallet.trim(),
        proposerReceiveWallet: proposalReceiveWallet.trim(),
        proposedWantAmount: amt,
        message: proposalMsg,
      });
      setProposalOffer(null);
      setProposalMsg('');
      setFeedback({kind: 'ok', text: 'Contrapropuesta enviada al creador de la oferta.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo enviar la contrapropuesta.'});
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAndRecordTx = async (offer: P2pOfferDoc, explicitHash?: string) => {
    if (!requireVerifiedUser() || !userUid) return;
    const isCreator = offer.creatorId === userUid;
    const role = isCreator ? 'creator' : 'counterparty';
    const network = isCreator ? offer.offerNetwork : offer.wantNetwork;
    const expectedTo = isCreator ? offer.counterpartyReceiveWallet || '' : offer.creatorReceiveWallet;
    const hash = (explicitHash ?? txHashInput).trim();

    if (!hash) {
      setFeedback({kind: 'err', text: 'Pega el hash de la transacción enviada.'});
      return;
    }

    setVerifyingTx(true);
    setFeedback(null);
    try {
      const check = await verifyOnChainTransaction({network, txHash: hash, expectedTo});
      if (!check.verified) {
        setFeedback({kind: 'err', text: check.message});
        return;
      }
      const {completed} = await recordVerifiedTx({offer, role, txHash: hash});
      setTxHashInput('');
      setFeedback({
        kind: 'ok',
        text: completed
          ? 'Ambas transacciones verificadas en cadena. Intercambio completado.'
          : 'Tu transacción fue verificada en la blockchain. Esperando la verificación de la contraparte.',
      });
    } catch {
      setFeedback({kind: 'err', text: 'Error al registrar la verificación.'});
    } finally {
      setVerifyingTx(false);
    }
  };

  const handleDirectPayAndVerify = async (offer: P2pOfferDoc) => {
    if (!userUid) return;
    const isCreator = offer.creatorId === userUid;
    const net = isCreator ? offer.offerNetwork : offer.wantNetwork;
    const symbol = isCreator ? offer.offerSymbol : offer.wantSymbol;
    const amount = isCreator ? offer.offerAmount : offer.wantAmount;
    const fromAddr = isCreator ? offer.creatorWallet : offer.counterpartyWallet || '';
    const toAddr = isCreator ? offer.counterpartyReceiveWallet || '' : offer.creatorReceiveWallet;

    if (net !== 'ethereum' && net !== 'bsc' && net !== 'polygon') return;
    if (symbol === 'USDC') {
      setFeedback({
        kind: 'err',
        text: 'Para tokens ERC-20 (USDC), realiza el envío desde tu billetera y pega el hash aquí para verificarlo en cadena.',
      });
      return;
    }

    setDirectSending(true);
    setFeedback(null);
    try {
      const hash = await sendDirectEvmTransfer({network: net, fromAddress: fromAddr, toAddress: toAddr, amount});
      setTxHashInput(hash);
      setFeedback({
        kind: 'ok',
        text: 'Transacción firmada y enviada. Espera unos segundos a que se confirme en bloque y pulsa "Verificar en cadena".',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setFeedback({kind: 'err', text: msg || 'Envío cancelado o rechazado desde tu billetera.'});
    } finally {
      setDirectSending(false);
    }
  };

  const handleSendReview = async () => {
    if (!reviewTarget || !requireVerifiedUser() || !userUid) return;
    setBusy(true);
    try {
      await submitUserReview({
        targetUserId: reviewTarget.targetUid,
        authorId: userUid,
        authorLabel: userDisplayName.split(/\s+/)[0] || 'Usuario',
        offerId: reviewTarget.offer.offerId,
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewTarget(null);
      setReviewComment('');
      setFeedback({kind: 'ok', text: 'Calificación publicada en el perfil del usuario.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo enviar la reseña (es posible que ya hayas calificado este intercambio).'});
    } finally {
      setBusy(false);
    }
  };

  const handleSendReport = async () => {
    if (!reportTarget || !requireVerifiedUser() || !userUid) return;
    setBusy(true);
    try {
      await submitReport({
        reporterId: userUid,
        reporterLabel: userDisplayName.split(/\s+/)[0] || 'Usuario',
        targetType: reportTarget.type,
        targetId: reportTarget.id,
        reason: reportReason,
        details: reportDetails,
      });
      setReportTarget(null);
      setReportDetails('');
      setFeedback({kind: 'ok', text: 'Denuncia enviada al equipo de moderación.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo enviar el reporte.'});
    } finally {
      setBusy(false);
    }
  };

  const handleBlockUser = async (targetUid: string) => {
    if (!userUid) {
      onRequireAuth();
      return;
    }
    try {
      const next = await toggleBlockedUser(userUid, blockedUserIds, targetUid);
      onBlockedUsersChange(next);
      setFeedback({kind: 'ok', text: 'Lista de usuarios bloqueados actualizada.'});
    } catch {
      setFeedback({kind: 'err', text: 'No se pudo actualizar el bloqueo.'});
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            Mercado P2P global
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Publica ofertas, negocia con contrapropuestas y verifica cada transacción directamente en la blockchain.
            Comisión transparente actual: <span className="font-mono font-medium text-slate-700 dark:text-slate-300">{(feeBps / 100).toFixed(2)}%</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!userUid) {
              onRequireAuth();
              return;
            }
            const firstMatch = wallets.find((w) => w.network === offerNetwork);
            if (firstMatch && !creatorWallet) setCreatorWallet(firstMatch.address);
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Publicar oferta
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search & filters */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar moneda, red, usuario o condiciones..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={assetFilter}
            onChange={(e) => setAssetFilter(e.target.value as 'all' | P2pAssetSymbol)}
            aria-label="Filtrar por moneda"
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="all">Todas las monedas</option>
            {enabledAssets.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            value={networkFilter}
            onChange={(e) => setNetworkFilter(e.target.value as 'all' | WalletNetwork)}
            aria-label="Filtrar por red"
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="all">Todas las redes</option>
            {enabledNetworks.map((n) => (
              <option key={n} value={n}>{NETWORK_META[n].label}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | P2pOfferStatus)}
            aria-label="Filtrar por estado"
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="all">Todos los estados</option>
            <option value="open">Abiertas</option>
            <option value="escrow_pending">Verificando en cadena</option>
            <option value="completed">Completadas</option>
            <option value="disputed">En disputa</option>
          </select>

          <button
            type="button"
            onClick={() => setFeaturedOnly((f) => !f)}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
              featuredOnly
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            Solo destacadas
          </button>
        </div>
      </div>

      {/* Offers grid */}
      {filteredOffers.length === 0 ? (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 px-6 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No hay ofertas que coincidan con tus filtros actuales.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Publica la primera oferta para conectar con usuarios y billeteras de todo el mundo.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredOffers.map((offer) => {
            const creatorProf = publicProfiles[offer.creatorId];
            const avgRating =
              creatorProf && creatorProf.ratingCount > 0
                ? (creatorProf.ratingSum / creatorProf.ratingCount).toFixed(1)
                : null;
            const isCreator = Boolean(userUid && offer.creatorId === userUid);
            const isCounterparty = Boolean(userUid && offer.counterpartyId === userUid);
            const isParticipant = isCreator || isCounterparty;
            const offerUsd = (priceMap.get(offer.offerSymbol)?.priceUsd ?? 0) * offer.offerAmount * fx;

            return (
              <article
                key={offer.offerId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {offer.creatorLabel}
                      </span>
                      {avgRating && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-amber-600 dark:text-amber-400">
                          <Star className="h-3 w-3 fill-current" />
                          {avgRating}
                        </span>
                      )}
                      {creatorProf && creatorProf.completedTrades > 0 && (
                        <span>· {creatorProf.completedTrades} compl.</span>
                      )}
                      {offer.isFeatured && (
                        <span className="font-medium text-blue-700 dark:text-blue-400">· Destacada</span>
                      )}
                    </div>

                    <span
                      className={`text-xs font-medium shrink-0 ${
                        offer.status === 'open'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : offer.status === 'escrow_pending'
                            ? 'text-amber-700 dark:text-amber-400'
                            : offer.status === 'completed'
                              ? 'text-blue-700 dark:text-blue-400'
                              : offer.status === 'disputed'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-slate-500'
                      }`}
                    >
                      {STATUS_LABELS[offer.status]}
                    </span>
                  </div>

                  {/* Trade pair */}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <CoinIcon symbol={offer.offerSymbol} size={28} />
                      <div>
                        <p className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white leading-tight">
                          {formatCrypto(offer.offerAmount, offer.offerSymbol)} {offer.offerSymbol}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {NETWORK_META[offer.offerNetwork].label}
                        </p>
                      </div>
                    </div>

                    <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />

                    <div className="flex items-center gap-2">
                      <CoinIcon symbol={offer.wantSymbol} size={28} />
                      <div>
                        <p className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white leading-tight">
                          {formatCrypto(offer.wantAmount, offer.wantSymbol)} {offer.wantSymbol}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {NETWORK_META[offer.wantNetwork].label}
                        </p>
                      </div>
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Tasa: 1 {offer.offerSymbol} = {formatRate(offer.exchangeRate)} {offer.wantSymbol}
                    {offerUsd > 0 && ` · ≈ ${formatFiat(offerUsd, currency)}`}
                    {' · '}Comisión {(offer.feeBps / 100).toFixed(2)}%
                  </p>

                  {offer.terms && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {offer.terms}
                    </p>
                  )}

                  {offer.suspiciousFlag && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{offer.suspiciousReason || 'Tasa fuera del rango habitual de mercado.'}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3.5">
                  <span className="text-[11px] text-slate-400">{formatTimestamp(offer.createdAt)}</span>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isCreator && offer.status === 'open' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (!userUid) return onRequireAuth();
                            setProposalOffer(offer);
                            setProposalWantAmount(String(offer.wantAmount));
                            setProposalWallet(wallets.find((w) => w.network === offer.wantNetwork)?.address || '');
                            setProposalReceiveWallet(wallets.find((w) => w.network === offer.offerNetwork)?.address || '');
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Proponer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!userUid) return onRequireAuth();
                            setAcceptOffer(offer);
                            setAcceptWallet(wallets.find((w) => w.network === offer.wantNetwork)?.address || '');
                            setAcceptReceiveWallet(wallets.find((w) => w.network === offer.offerNetwork)?.address || '');
                          }}
                          className="rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          Aceptar
                        </button>
                      </>
                    )}

                    {(isParticipant || offer.status !== 'open') && (
                      <button
                        type="button"
                        onClick={() => setDetailOffer(offer)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {offer.status === 'escrow_pending' ? 'Verificar tx' : 'Detalles'}
                      </button>
                    )}

                    {!isCreator && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!userUid) return onRequireAuth();
                          setReportTarget({type: 'offer', id: offer.offerId, label: `${offer.offerSymbol}/${offer.wantSymbol}`});
                        }}
                        aria-label="Reportar oferta"
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Publish offer modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Publicar oferta P2P
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Especifica monedas, redes, direcciones públicas y condiciones del intercambio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ofrezco</label>
                  <select
                    value={offerSymbol}
                    onChange={(e) => {
                      const s = e.target.value as P2pAssetSymbol;
                      setOfferSymbol(s);
                      setOfferNetwork(defaultNetworkForSymbol(s));
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {enabledAssets.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Red</label>
                  <select
                    value={offerNetwork}
                    onChange={(e) => setOfferNetwork(e.target.value as WalletNetwork)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {enabledNetworks.map((n) => (
                      <option key={n} value={n}>{NETWORK_META[n].shortLabel}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Cantidad</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={offerAmount}
                    onChange={(e) => /^[0-9]*[.,]?[0-9]*$/.test(e.target.value) && setOfferAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 font-mono text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tu billetera de origen ({NETWORK_META[offerNetwork].label})
                </label>
                <input
                  type="text"
                  value={creatorWallet}
                  onChange={(e) => setCreatorWallet(e.target.value)}
                  placeholder={wallets.find((w) => w.network === offerNetwork)?.address || NETWORK_META[offerNetwork].placeholder}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Solicito</label>
                  <select
                    value={wantSymbol}
                    onChange={(e) => {
                      const s = e.target.value as P2pAssetSymbol;
                      setWantSymbol(s);
                      setWantNetwork(defaultNetworkForSymbol(s));
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {enabledAssets.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Red</label>
                  <select
                    value={wantNetwork}
                    onChange={(e) => setWantNetwork(e.target.value as WalletNetwork)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {enabledNetworks.map((n) => (
                      <option key={n} value={n}>{NETWORK_META[n].shortLabel}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Cantidad</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={wantAmount}
                    onChange={(e) => /^[0-9]*[.,]?[0-9]*$/.test(e.target.value) && setWantAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 font-mono text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tu billetera de recepción ({NETWORK_META[wantNetwork].label})
                </label>
                <input
                  type="text"
                  value={creatorReceiveWallet}
                  onChange={(e) => setCreatorReceiveWallet(e.target.value)}
                  placeholder={wallets.find((w) => w.network === wantNetwork)?.address || NETWORK_META[wantNetwork].placeholder}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Condiciones del intercambio
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs cursor-pointer">
                <span className="text-slate-700 dark:text-slate-300">
                  Publicación destacada en la parte superior ({formatFiat(featuredFeeUsd * fx, currency)} tarifa ref.)
                </span>
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
              </label>

              {liveRiskPreview.suspicious && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{liveRiskPreview.reason}. La oferta mostrará una alerta de riesgo.</span>
                </div>
              )}

              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between">
                <span>Comisión estimada ({feePreview.feePercentLabel})</span>
                <span className="font-mono tabular-nums">
                  {formatCrypto(feePreview.feeAmount, offerSymbol)} {offerSymbol}
                </span>
              </div>

              {wallets.length === 0 && (
                <button
                  type="button"
                  onClick={onOpenConnectWallet}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 underline cursor-pointer"
                >
                  Conectar una billetera para autocompletar direcciones
                </button>
              )}

              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublish()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirmar y publicar oferta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Accept offer modal */}
      {acceptOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Confirmar aceptación de oferta
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Enviarás{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {formatCrypto(acceptOffer.wantAmount, acceptOffer.wantSymbol)} {acceptOffer.wantSymbol}
              </strong>{' '}
              ({NETWORK_META[acceptOffer.wantNetwork].label}) y recibirás{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {formatCrypto(acceptOffer.offerAmount, acceptOffer.offerSymbol)} {acceptOffer.offerSymbol}
              </strong>{' '}
              ({NETWORK_META[acceptOffer.offerNetwork].label}). Comisión: {(acceptOffer.feeBps / 100).toFixed(2)}%.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tu dirección de origen ({NETWORK_META[acceptOffer.wantNetwork].label})
              </label>
              <input
                type="text"
                value={acceptWallet}
                onChange={(e) => setAcceptWallet(e.target.value)}
                placeholder={NETWORK_META[acceptOffer.wantNetwork].placeholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tu dirección donde recibes ({NETWORK_META[acceptOffer.offerNetwork].label})
              </label>
              <input
                type="text"
                value={acceptReceiveWallet}
                onChange={(e) => setAcceptReceiveWallet(e.target.value)}
                placeholder={NETWORK_META[acceptOffer.offerNetwork].placeholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAcceptOffer(null)}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmAccept()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Aceptar intercambio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Counter-proposal modal */}
      {proposalOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Enviar contrapropuesta
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Oferta actual: {formatCrypto(proposalOffer.offerAmount, proposalOffer.offerSymbol)} {proposalOffer.offerSymbol} por{' '}
              {formatCrypto(proposalOffer.wantAmount, proposalOffer.wantSymbol)} {proposalOffer.wantSymbol}.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ¿Cuánto {proposalOffer.wantSymbol} propones entregar?
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={proposalWantAmount}
                onChange={(e) => /^[0-9]*[.,]?[0-9]*$/.test(e.target.value) && setProposalWantAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tu dirección de origen ({NETWORK_META[proposalOffer.wantNetwork].label})
              </label>
              <input
                type="text"
                value={proposalWallet}
                onChange={(e) => setProposalWallet(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tu dirección de recepción ({NETWORK_META[proposalOffer.offerNetwork].label})
              </label>
              <input
                type="text"
                value={proposalReceiveWallet}
                onChange={(e) => setProposalReceiveWallet(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Mensaje (opcional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={proposalMsg}
                onChange={(e) => setProposalMsg(e.target.value)}
                placeholder="Puedo enviar de inmediato por..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProposalOffer(null)}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitProposal()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Enviar propuesta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail, Proposals & On-Chain Verification Drawer Modal */}
      {detailOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-8 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {detailOffer.offerSymbol} ↔ {detailOffer.wantSymbol}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Estado: <strong>{STATUS_LABELS[detailOffer.status]}</strong> · Comisión {(detailOffer.feeBps / 100).toFixed(2)}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailOffer(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Verification checklist */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Creador ({detailOffer.creatorLabel}): {formatCrypto(detailOffer.offerAmount, detailOffer.offerSymbol)} {detailOffer.offerSymbol}
                </span>
                {detailOffer.creatorTxVerified ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verificada
                  </span>
                ) : (
                  <span className="text-slate-400">Pendiente</span>
                )}
              </div>
              {detailOffer.creatorTxHash && (
                <a
                  href={getExplorerTxUrl(detailOffer.offerNetwork, detailOffer.creatorTxHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-blue-700 dark:text-blue-400 underline"
                >
                  {shortenAddress(detailOffer.creatorTxHash, 10, 8)} <ExternalLink className="h-3 w-3" />
                </a>
              )}

              <div className="h-px bg-slate-100 dark:bg-slate-800" />

              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Contraparte ({detailOffer.counterpartyLabel || 'Por definir'}): {formatCrypto(detailOffer.wantAmount, detailOffer.wantSymbol)} {detailOffer.wantSymbol}
                </span>
                {detailOffer.counterpartyTxVerified ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verificada
                  </span>
                ) : (
                  <span className="text-slate-400">Pendiente</span>
                )}
              </div>
              {detailOffer.counterpartyTxHash && (
                <a
                  href={getExplorerTxUrl(detailOffer.wantNetwork, detailOffer.counterpartyTxHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-blue-700 dark:text-blue-400 underline"
                >
                  {shortenAddress(detailOffer.counterpartyTxHash, 10, 8)} <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {/* Verify tx box for participants while escrow_pending */}
            {detailOffer.status === 'escrow_pending' &&
              userUid &&
              (userUid === detailOffer.creatorId || userUid === detailOffer.counterpartyId) && (
                <div className="space-y-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                    Verifica tu envío en blockchain
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Envía a:{' '}
                    <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                      {userUid === detailOffer.creatorId
                        ? detailOffer.counterpartyReceiveWallet
                        : detailOffer.creatorReceiveWallet}
                    </span>
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={txHashInput}
                      onChange={(e) => setTxHashInput(e.target.value)}
                      placeholder="Pega el hash de transacción confirmado"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={verifyingTx}
                      onClick={() => void handleVerifyAndRecordTx(detailOffer)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {verifyingTx && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Verificar en cadena
                    </button>
                  </div>

                  {((userUid === detailOffer.creatorId &&
                    NETWORK_META[detailOffer.offerNetwork].supportsDirectSign &&
                    detailOffer.offerSymbol !== 'USDC') ||
                    (userUid === detailOffer.counterpartyId &&
                      NETWORK_META[detailOffer.wantNetwork].supportsDirectSign &&
                      detailOffer.wantSymbol !== 'USDC')) && (
                    <button
                      type="button"
                      disabled={directSending}
                      onClick={() => void handleDirectPayAndVerify(detailOffer)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {directSending ? 'Firmando en billetera…' : 'Firmar envío directo con mi extensión'}
                    </button>
                  )}
                </div>
              )}

            {/* Proposals list */}
            {detailProposals.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <MessageSquare className="h-3.5 w-3.5" /> Contrapropuestas ({detailProposals.length})
                </h4>
                {detailProposals.map((prop) => (
                  <div
                    key={prop.proposalId}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {prop.proposerLabel} propone{' '}
                        <span className="font-mono">
                          {formatCrypto(prop.proposedWantAmount, detailOffer.wantSymbol)} {detailOffer.wantSymbol}
                        </span>
                      </p>
                      {prop.message && <p className="text-slate-500 dark:text-slate-400 mt-0.5">{prop.message}</p>}
                    </div>
                    {prop.status === 'open' && userUid === detailOffer.creatorId && detailOffer.status === 'open' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await acceptProposal(detailOffer, prop);
                            setFeedback({kind: 'ok', text: 'Contrapropuesta aceptada. Pasó a verificación en cadena.'});
                          }}
                          className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 font-medium text-white cursor-pointer"
                        >
                          Aceptar
                        </button>
                        <button
                          type="button"
                          onClick={() => void rejectProposal(detailOffer.offerId, prop.proposalId)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Rechazar
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400">{prop.status === 'accepted' ? 'Aceptada' : prop.status === 'rejected' ? 'Rechazada' : 'Pendiente'}</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs">
              <div className="flex items-center gap-3">
                {userUid === detailOffer.creatorId && detailOffer.status === 'open' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await cancelP2pOffer(detailOffer.offerId);
                      setDetailOffer(null);
                      setFeedback({kind: 'ok', text: 'Oferta cancelada.'});
                    }}
                    className="font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Cancelar oferta
                  </button>
                )}
                {userUid &&
                  detailOffer.status === 'escrow_pending' &&
                  (userUid === detailOffer.creatorId || userUid === detailOffer.counterpartyId) && (
                    <button
                      type="button"
                      onClick={async () => {
                        await disputeP2pOffer(detailOffer.offerId);
                        setFeedback({kind: 'ok', text: 'Disputa abierta para revisión administrativa.'});
                      }}
                      className="font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      Abrir disputa
                    </button>
                  )}
                {userUid &&
                  detailOffer.status === 'completed' &&
                  (userUid === detailOffer.creatorId || userUid === detailOffer.counterpartyId) && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetUid =
                          userUid === detailOffer.creatorId
                            ? detailOffer.counterpartyId || ''
                            : detailOffer.creatorId;
                        const targetLabel =
                          userUid === detailOffer.creatorId
                            ? detailOffer.counterpartyLabel || 'Contraparte'
                            : detailOffer.creatorLabel;
                        if (targetUid) {
                          setReviewTarget({offer: detailOffer, targetUid, targetLabel});
                        }
                      }}
                      className="font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Calificar contraparte
                    </button>
                  )}
              </div>

              {userUid && userUid !== detailOffer.creatorId && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleBlockUser(detailOffer.creatorId)}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {blockedUserIds.includes(detailOffer.creatorId) ? 'Desbloquear' : 'Bloquear'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({
                        type: 'user',
                        id: detailOffer.creatorId,
                        label: detailOffer.creatorLabel,
                      })
                    }
                    className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" /> Reportar
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Review modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Calificar a {reviewTarget.targetLabel}
            </h3>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  className="p-1 cursor-pointer"
                  aria-label={`${star} estrellas`}
                >
                  <Star
                    className={`h-6 w-6 ${
                      star <= reviewRating
                        ? 'text-amber-500 fill-amber-500'
                        : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              maxLength={300}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="¿Cómo fue tu experiencia con este intercambio?"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="rounded-lg px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendReview()}
                className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Enviar calificación
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Reportar {reportTarget.type === 'offer' ? 'oferta' : 'usuario'}
            </h3>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option>Precio sospechoso o posible fraude</option>
              <option>Incumplimiento de intercambio</option>
              <option>Suplantación o conducta abusiva</option>
              <option>Otro motivo</option>
            </select>
            <textarea
              rows={3}
              maxLength={500}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Describe brevemente lo ocurrido..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="rounded-lg px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendReport()}
                className="rounded-lg bg-rose-700 hover:bg-rose-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Enviar reporte
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
