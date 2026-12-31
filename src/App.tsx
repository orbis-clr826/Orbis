import {useCallback, useEffect, useMemo, useState} from 'react';
import {onAuthStateChanged, signOut, type User} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {Moon, RefreshCw, Shield, Sun, Wallet} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {ensureUserWallet, updatePreferredCurrency} from './lib/exchange';
import {
  fetchWalletBalances,
  removeWalletFromFirestore,
  saveWalletToFirestore,
  shortenAddress,
} from './lib/wallets';
import {ADMIN_EMAIL} from './config/networks';
import {formatFiat} from './lib/format';
import type {
  ActiveTab,
  AssetSymbol,
  ConnectedWalletDoc,
  FiatCurrency,
  LimitOrderDoc,
  MarketPrice,
  OnChainBalance,
  P2pOfferDoc,
  PlatformConfigDoc,
  PricesResponse,
  PublicProfileDoc,
  TransactionDoc,
  UserProfile,
  WalletNetwork,
} from './types';
import {ErrorBoundary} from './components/ErrorBoundary';
import {Header} from './components/Header';
import {PriceChart} from './components/PriceChart';
import {OrderBook} from './components/OrderBook';
import {SwapConsole} from './components/SwapConsole';
import {MarketsView} from './components/MarketsView';
import {WalletsView} from './components/WalletsView';
import {P2pMarketView} from './components/P2pMarketView';
import {AccountPanelView} from './components/AccountPanelView';
import {AdminView} from './components/AdminView';
import {WalletModal} from './components/WalletModal';
import {AuthModal} from './components/AuthModal';
import {CoinIcon} from './components/CoinIcon';

const EMPTY_BALANCES: Record<AssetSymbol, number> = {
  BTC: 0,
  ETH: 0,
  BNB: 0,
  SOL: 0,
  USDC: 0,
  POL: 0,
  XRP: 0,
  ADA: 0,
  LINK: 0,
  DOT: 0,
};

function OrbisApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('intercambiar');
  const [prices, setPrices] = useState<MarketPrice[]>([]);
  const [eurRate, setEurRate] = useState<number>(0.92);
  const [priceSource, setPriceSource] = useState<'live' | 'binance' | 'cache'>('live');
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loadingPrices, setLoadingPrices] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const [fromSymbol, setFromSymbol] = useState<AssetSymbol>('USDC');
  const [toSymbol, setToSymbol] = useState<AssetSymbol>('BTC');
  const [externalTargetUsdPrice, setExternalTargetUsdPrice] = useState<number | null>(null);

  const [currency, setCurrency] = useState<FiatCurrency>(() => {
    const saved = localStorage.getItem('orbis_currency');
    return saved === 'EUR' ? 'EUR' : 'USD';
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('orbis_theme') === 'dark';
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);

  const [balances, setBalances] = useState<Record<AssetSymbol, number>>(EMPTY_BALANCES);
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [orders, setOrders] = useState<LimitOrderDoc[]>([]);

  const [platformConfig, setPlatformConfig] = useState<PlatformConfigDoc | null>(null);
  const [publicProfiles, setPublicProfiles] = useState<Record<string, PublicProfileDoc>>({});

  const [walletModalOpen, setWalletModalOpen] = useState<boolean>(false);
  const [guestWallets, setGuestWallets] = useState<ConnectedWalletDoc[]>(() => {
    try {
      const raw = localStorage.getItem('orbis_guest_wallets');
      const parsed = raw ? (JSON.parse(raw) as ConnectedWalletDoc[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [cloudWallets, setCloudWallets] = useState<ConnectedWalletDoc[]>([]);
  const [walletBalances, setWalletBalances] = useState<Record<string, OnChainBalance[]>>({});
  const [loadingWalletIds, setLoadingWalletIds] = useState<Record<string, boolean>>({});

  const [openP2pOffers, setOpenP2pOffers] = useState<P2pOfferDoc[]>([]);
  const [myCreatedOffers, setMyCreatedOffers] = useState<P2pOfferDoc[]>([]);
  const [myCounterpartyOffers, setMyCounterpartyOffers] = useState<P2pOfferDoc[]>([]);
  const [adminOffers, setAdminOffers] = useState<P2pOfferDoc[]>([]);

  const uid = user?.uid ?? null;
  const isAdmin = Boolean(user?.emailVerified && user.email === ADMIN_EMAIL);
  const connectedWallets = user ? cloudWallets : guestWallets;

  useEffect(() => {
    localStorage.setItem('orbis_guest_wallets', JSON.stringify(guestWallets));
  }, [guestWallets]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('orbis_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem('orbis_currency', currency);
  }, [currency]);

  const fetchPrices = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/prices');
      if (!res.ok) throw new Error('Prices HTTP error');
      const data = (await res.json()) as PricesResponse;
      if (Array.isArray(data.prices) && data.prices.length > 0) {
        setPrices(data.prices);
        setEurRate(data.eurRate || 0.92);
        setPriceSource(data.source);
        setLastUpdated(data.updatedAt);
      }
    } catch {
      // Keep last known prices silently if transient error
    } finally {
      setLoadingPrices(false);
      if (isManual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchPrices(false);
    const interval = window.setInterval(() => {
      void fetchPrices(false);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [fetchPrices]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserWallet(nextUser);
        } catch (err) {
          console.error('Wallet init error:', err);
        }
      } else {
        setUserProfile(null);
        setBlockedUserIds([]);
        setBalances(EMPTY_BALANCES);
        setTransactions([]);
        setOrders([]);
        if (activeTab === 'admin') setActiveTab('intercambiar');
      }
    });
    return unsub;
  }, [activeTab]);

  // Public platform configuration (fees, enabled networks & assets)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'platformConfig', 'settings'),
      (snap) => {
        if (snap.exists()) {
          setPlatformConfig(snap.data() as PlatformConfigDoc);
        }
      },
      () => {
        // Fallback silently to defaults in config/networks.ts
      }
    );
    return unsub;
  }, []);

  // Public profiles directory (reputation & display names)
  useEffect(() => {
    const q = query(collection(db, 'publicProfiles'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const map: Record<string, PublicProfileDoc> = {};
        snap.forEach((d) => {
          const data = d.data() as PublicProfileDoc;
          map[data.uid || d.id] = data;
        });
        setPublicProfiles(map);
      },
      () => {
        // Non-fatal fallback
      }
    );
    return unsub;
  }, []);

  // Subscribe to current user profile document
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as UserProfile;
        setUserProfile(data);
        if (data.preferredCurrency === 'USD' || data.preferredCurrency === 'EUR') {
          setCurrency(data.preferredCurrency);
        }
        setBlockedUserIds(Array.isArray(data.blockedUserIds) ? data.blockedUserIds : []);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );
    return unsubProfile;
  }, [authReady, uid]);

  // Subscribe to live virtual balances
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = `users/${uid}/balances`;
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(20));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<AssetSymbol, number> = {...EMPTY_BALANCES};
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const sym = data.symbol as AssetSymbol;
          if (sym in next) {
            next[sym] = Number(data.amount || 0);
          }
        });
        setBalances(next);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid]);

  // Subscribe to virtual transactions
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = `users/${uid}/transactions`;
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: TransactionDoc[] = snap.docs
          .map((d) => d.data() as TransactionDoc)
          .sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12));
        setTransactions(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid]);

  // Subscribe to limit orders
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = `users/${uid}/orders`;
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: LimitOrderDoc[] = snap.docs
          .map((d) => d.data() as LimitOrderDoc)
          .sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12));
        setOrders(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid]);

  // Subscribe to linked external wallets
  useEffect(() => {
    if (!authReady || !uid) {
      setCloudWallets([]);
      return;
    }
    const path = `users/${uid}/wallets`;
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as ConnectedWalletDoc)
          .sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12));
        setCloudWallets(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid]);

  // Public open P2P offers
  useEffect(() => {
    const q = query(collection(db, 'p2pOffers'), where('status', '==', 'open'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setOpenP2pOffers(snap.docs.map((d) => d.data() as P2pOfferDoc));
      },
      (err) => console.error('P2P open offers listener error:', err)
    );
    return unsub;
  }, []);

  // Current user's created P2P offers
  useEffect(() => {
    if (!authReady || !uid) {
      setMyCreatedOffers([]);
      return;
    }
    const q = query(collection(db, 'p2pOffers'), where('creatorId', '==', uid), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMyCreatedOffers(snap.docs.map((d) => d.data() as P2pOfferDoc));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'p2pOffers')
    );
    return unsub;
  }, [authReady, uid]);

  // Current user's accepted P2P offers (counterparty)
  useEffect(() => {
    if (!authReady || !uid) {
      setMyCounterpartyOffers([]);
      return;
    }
    const q = query(collection(db, 'p2pOffers'), where('counterpartyId', '==', uid), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMyCounterpartyOffers(snap.docs.map((d) => d.data() as P2pOfferDoc));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'p2pOffers')
    );
    return unsub;
  }, [authReady, uid]);

  // Admin full offers feed
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAdminOffers([]);
      return;
    }
    const q = query(collection(db, 'p2pOffers'), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAdminOffers(
          snap.docs
            .map((d) => d.data() as P2pOfferDoc)
            .sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12))
        );
      },
      () => {
        setAdminOffers([]);
      }
    );
    return unsub;
  }, [authReady, isAdmin]);

  const p2pOffers = useMemo(() => {
    const byId = new Map<string, P2pOfferDoc>();
    openP2pOffers.forEach((o) => byId.set(o.offerId, o));
    myCreatedOffers.forEach((o) => byId.set(o.offerId, o));
    myCounterpartyOffers.forEach((o) => byId.set(o.offerId, o));
    if (isAdmin) adminOffers.forEach((o) => byId.set(o.offerId, o));
    return Array.from(byId.values()).sort(
      (a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12)
    );
  }, [openP2pOffers, myCreatedOffers, myCounterpartyOffers, adminOffers, isAdmin]);

  const refreshWalletBalance = useCallback(async (wallet: ConnectedWalletDoc) => {
    setLoadingWalletIds((prev) => ({...prev, [wallet.walletId]: true}));
    try {
      const list = await fetchWalletBalances(wallet.network, wallet.address);
      setWalletBalances((prev) => ({...prev, [wallet.walletId]: list}));
    } catch {
      // Mark attempted so transient RPC errors wait for manual refresh
      setWalletBalances((prev) => (wallet.walletId in prev ? prev : {...prev, [wallet.walletId]: []}));
    } finally {
      setLoadingWalletIds((prev) => ({...prev, [wallet.walletId]: false}));
    }
  }, []);

  useEffect(() => {
    connectedWallets.forEach((w) => {
      if (!(w.walletId in walletBalances) && !loadingWalletIds[w.walletId]) {
        void refreshWalletBalance(w);
      }
    });
  }, [connectedWallets, walletBalances, loadingWalletIds, refreshWalletBalance]);

  const handleWalletConnected = async (params: {
    network: WalletNetwork;
    address: string;
    label: string;
    providerName: string;
    connectionType: 'injected' | 'manual';
    initialBalances?: OnChainBalance[];
  }) => {
    if (uid) {
      const saved = await saveWalletToFirestore({
        uid,
        network: params.network,
        address: params.address,
        label: params.label,
        providerName: params.providerName,
        connectionType: params.connectionType,
      });
      if (params.initialBalances) {
        setWalletBalances((prev) => ({...prev, [saved.walletId]: params.initialBalances!}));
      }
    } else {
      const walletId = `w_${params.network}_${params.address.toLowerCase().slice(0, 12)}_${params.address.toLowerCase().slice(-6)}`;
      const localDoc: ConnectedWalletDoc = {
        walletId,
        ownerId: 'local',
        network: params.network,
        address: params.address.trim(),
        label: params.label.trim().slice(0, 60) || params.providerName,
        providerName: params.providerName,
        connectionType: params.connectionType,
      };
      setGuestWallets((prev) => {
        const filtered = prev.filter((w) => w.walletId !== walletId);
        return [localDoc, ...filtered];
      });
      if (params.initialBalances) {
        setWalletBalances((prev) => ({...prev, [walletId]: params.initialBalances!}));
      }
    }
    setActiveTab('billeteras');
  };

  const handleRemoveWallet = async (wallet: ConnectedWalletDoc) => {
    if (uid && wallet.ownerId === uid) {
      await removeWalletFromFirestore(uid, wallet.walletId);
    } else {
      setGuestWallets((prev) => prev.filter((w) => w.walletId !== wallet.walletId));
    }
    setWalletBalances((prev) => {
      const next = {...prev};
      delete next[wallet.walletId];
      return next;
    });
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleCurrencyChange = async (next: FiatCurrency) => {
    setCurrency(next);
    if (uid) {
      try {
        await updatePreferredCurrency(uid, next);
      } catch {
        // Keep local preference even if write fails
      }
    }
  };

  const handleSwapPair = () => {
    setFromSymbol(toSymbol);
    setToSymbol(fromSymbol);
  };

  const handleTradeAsset = (symbol: AssetSymbol) => {
    if (symbol === 'USDC') {
      setFromSymbol('BTC');
      setToSymbol('USDC');
    } else {
      setFromSymbol('USDC');
      setToSymbol(symbol);
    }
    setActiveTab('intercambiar');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const activeChartAsset = useMemo(() => {
    const preferred = toSymbol === 'USDC' ? fromSymbol : toSymbol;
    return prices.find((p) => p.symbol === preferred) ?? prices[0];
  }, [prices, fromSymbol, toSymbol]);

  const fx = currency === 'EUR' ? eurRate : 1;

  const formattedUpdatedTime = useMemo(() => {
    if (!lastUpdated) return '';
    return new Date(lastUpdated).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [lastUpdated]);

  const resolvedDisplayName =
    userProfile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Usuario';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        authLoading={!authReady}
        isAdmin={isAdmin}
        onSignIn={() => setAuthModalOpen(true)}
        onSignOut={() => void handleSignOut()}
        currency={currency}
        onToggleCurrency={(next) => void handleCurrencyChange(next)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />

      <main className="flex-1 mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Quick Workspace Toolbar below header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 overflow-x-auto">
            {prices.slice(0, 4).map((item) => {
              const selected = activeChartAsset?.symbol === item.symbol && activeTab === 'intercambiar';
              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => handleTradeAsset(item.symbol)}
                  className={`inline-flex items-center gap-2 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <CoinIcon symbol={item.symbol} size={18} />
                  <span>{item.symbol}</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatFiat(item.priceUsd * fx, currency)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'admin'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Admin
              </button>
            )}

            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wallet className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              <span>
                {connectedWallets.length > 0
                  ? connectedWallets.length === 1
                    ? shortenAddress(connectedWallets[0].address, 4, 4)
                    : `${connectedWallets.length} billeteras`
                  : 'Conectar billetera'}
              </span>
            </button>

            <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
              {(['USD', 'EUR'] as FiatCurrency[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => void handleCurrencyChange(c)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    currency === c
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void fetchPrices(true)}
              aria-label="Actualizar precios"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline font-mono tabular-nums">
                {formattedUpdatedTime || 'Actualizar'}
              </span>
            </button>
          </div>
        </div>

        {/* Non-blocking email verification reminder on P2P/Panel */}
        {user && !user.emailVerified && activeTab === 'p2p' && (
          <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <span>
              Verifica tu correo electrónico para publicar o aceptar ofertas P2P con mayor seguridad.
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('panel')}
              className="font-semibold underline cursor-pointer shrink-0 self-start sm:self-auto"
            >
              Ir a mi panel
            </button>
          </div>
        )}

        {/* Main view */}
        {loadingPrices || prices.length === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 h-[460px] rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
            <div className="lg:col-span-4 h-[460px] rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          </div>
        ) : activeTab === 'intercambiar' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6 order-2 lg:order-1">
              {activeChartAsset && (
                <>
                  <PriceChart
                    asset={activeChartAsset}
                    currency={currency}
                    eurRate={eurRate}
                    darkMode={darkMode}
                  />
                  <OrderBook
                    symbol={activeChartAsset.symbol}
                    currency={currency}
                    eurRate={eurRate}
                    onSelectPrice={(usdPrice) => setExternalTargetUsdPrice(usdPrice)}
                  />
                </>
              )}
            </div>

            <div className="lg:col-span-4 lg:sticky lg:top-24 order-1 lg:order-2">
              <SwapConsole
                prices={prices}
                balances={balances}
                currency={currency}
                eurRate={eurRate}
                fromSymbol={fromSymbol}
                toSymbol={toSymbol}
                onChangeFrom={setFromSymbol}
                onChangeTo={setToSymbol}
                onSwapPair={handleSwapPair}
                userUid={uid}
                onRequireAuth={() => setAuthModalOpen(true)}
                onViewHistory={() => setActiveTab('panel')}
                externalTargetUsdPrice={externalTargetUsdPrice}
                onClearExternalTarget={() => setExternalTargetUsdPrice(null)}
                connectedWalletCount={connectedWallets.length}
                onOpenConnectWallet={() => setWalletModalOpen(true)}
                onOpenWalletsView={() => setActiveTab('billeteras')}
              />
            </div>
          </div>
        ) : activeTab === 'p2p' ? (
          <P2pMarketView
            offers={p2pOffers}
            publicProfiles={publicProfiles}
            wallets={connectedWallets}
            prices={prices}
            currency={currency}
            eurRate={eurRate}
            platformConfig={platformConfig}
            userUid={uid}
            userDisplayName={resolvedDisplayName}
            userEmailVerified={Boolean(user?.emailVerified)}
            blockedUserIds={blockedUserIds}
            onBlockedUsersChange={setBlockedUserIds}
            onRequireAuth={() => setAuthModalOpen(true)}
            onOpenConnectWallet={() => setWalletModalOpen(true)}
          />
        ) : activeTab === 'mercados' ? (
          <MarketsView
            prices={prices}
            currency={currency}
            eurRate={eurRate}
            onTradeAsset={handleTradeAsset}
          />
        ) : activeTab === 'billeteras' ? (
          <WalletsView
            wallets={connectedWallets}
            walletBalances={walletBalances}
            loadingWalletIds={loadingWalletIds}
            prices={prices}
            currency={currency}
            eurRate={eurRate}
            onOpenConnectModal={() => setWalletModalOpen(true)}
            onRefreshWallet={refreshWalletBalance}
            onRemoveWallet={handleRemoveWallet}
            onOpenP2pMarket={() => setActiveTab('p2p')}
          />
        ) : activeTab === 'panel' ? (
          <AccountPanelView
            user={user}
            userProfile={userProfile}
            publicProfiles={publicProfiles}
            prices={prices}
            balances={balances}
            transactions={transactions}
            orders={orders}
            wallets={connectedWallets}
            p2pOffers={p2pOffers}
            currency={currency}
            eurRate={eurRate}
            blockedUserIds={blockedUserIds}
            onBlockedUsersChange={setBlockedUserIds}
            onRequireAuth={() => setAuthModalOpen(true)}
            onTradeAsset={handleTradeAsset}
            onOpenP2pMarket={() => setActiveTab('p2p')}
            onOpenWalletsView={() => setActiveTab('billeteras')}
          />
        ) : (
          <AdminView
            isAdmin={isAdmin}
            offers={p2pOffers}
            platformConfig={platformConfig}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-6">
        <div className="mx-auto flex max-w-[1280px] flex-col sm:flex-row items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 text-xs text-slate-500 dark:text-slate-400">
          <p>
            Orbis · Intercambio global P2P con verificación on-chain y sin custodia de claves privadas.
          </p>
          <p>
            Fuente de precios:{' '}
            {priceSource === 'live'
              ? 'CoinGecko en vivo'
              : priceSource === 'binance'
                ? 'Binance en vivo'
                : 'Referencia en caché'}
          </p>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        onConnected={handleWalletConnected}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <OrbisApp />
    </ErrorBoundary>
  );
}
