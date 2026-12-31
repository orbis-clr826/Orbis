import {useMemo, useState} from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  AssetSymbol,
  ConnectedWalletDoc,
  FiatCurrency,
  MarketPrice,
  OnChainBalance,
} from '../types';
import {formatCrypto, formatFiat} from '../lib/format';
import {
  getExplorerTxUrl,
  getExplorerUrl,
  NETWORK_META,
  sendDirectEvmTransfer,
  shortenAddress,
  validateAddress,
} from '../lib/wallets';
import {CoinIcon} from './CoinIcon';

interface WalletsViewProps {
  wallets: ConnectedWalletDoc[];
  walletBalances: Record<string, OnChainBalance[]>;
  loadingWalletIds: Record<string, boolean>;
  prices: MarketPrice[];
  currency: FiatCurrency;
  eurRate: number;
  onOpenConnectModal: () => void;
  onRefreshWallet: (wallet: ConnectedWalletDoc) => Promise<void>;
  onRemoveWallet: (wallet: ConnectedWalletDoc) => Promise<void>;
  onOpenP2pMarket: () => void;
}

type EvmSendNetwork = 'ethereum' | 'bsc' | 'polygon';

export function WalletsView({
  wallets,
  walletBalances,
  loadingWalletIds,
  prices,
  currency,
  eurRate,
  onOpenConnectModal,
  onRefreshWallet,
  onRemoveWallet,
  onOpenP2pMarket,
}: WalletsViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendNetwork, setSendNetwork] = useState<EvmSendNetwork>('ethereum');
  const [sendFromAddr, setSendFromAddr] = useState<string>('');
  const [sendToAddr, setSendToAddr] = useState<string>('');
  const [sendAmount, setSendAmount] = useState<string>('0.01');
  const [sending, setSending] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txNetwork, setTxNetwork] = useState<EvmSendNetwork>('ethereum');
  const [feedback, setFeedback] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  const fx = currency === 'EUR' ? eurRate : 1;
  const priceMap = useMemo(() => new Map(prices.map((p) => [p.symbol, p])), [prices]);

  const totalOnChainUsd = useMemo(() => {
    let total = 0;
    wallets.forEach((w) => {
      const list = walletBalances[w.walletId] ?? [];
      list.forEach((b) => {
        const spot = priceMap.get(b.symbol as AssetSymbol)?.priceUsd ?? 0;
        total += b.amount * spot;
      });
    });
    return total;
  }, [wallets, walletBalances, priceMap]);

  const injectedEvmWallets = useMemo(
    () =>
      wallets.filter(
        (w) =>
          (w.network === 'ethereum' || w.network === 'bsc' || w.network === 'polygon') &&
          w.connectionType === 'injected'
      ),
    [wallets]
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleDirectSend = async () => {
    setFeedback(null);
    setTxHash(null);
    const fromAddr = sendFromAddr || injectedEvmWallets[0]?.address || '';
    const toAddr = sendToAddr.trim();
    const amount = parseFloat(sendAmount.replace(',', '.'));

    if (!fromAddr) {
      setFeedback({
        kind: 'err',
        text: 'Conecta primero una billetera EVM mediante extensión (MetaMask, Rabby, Trust, Coinbase o Binance Web3).',
      });
      return;
    }
    if (!validateAddress(sendNetwork, toAddr)) {
      setFeedback({
        kind: 'err',
        text: `La dirección de destino no es válida para ${NETWORK_META[sendNetwork].label}.`,
      });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFeedback({kind: 'err', text: 'Ingresa una cantidad válida mayor a cero.'});
      return;
    }

    setSending(true);
    try {
      const hash = await sendDirectEvmTransfer({
        network: sendNetwork,
        fromAddress: fromAddr,
        toAddress: toAddr,
        amount,
      });
      setTxHash(hash);
      setTxNetwork(sendNetwork);
      setFeedback({
        kind: 'ok',
        text: `Transacción firmada y enviada a la red ${NETWORK_META[sendNetwork].label}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('rejected') || msg.toLowerCase().includes('denied')) {
        setFeedback({kind: 'err', text: 'Envío cancelado desde tu billetera.'});
      } else {
        setFeedback({kind: 'err', text: msg || 'No se pudo iniciar la transferencia.'});
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            Billeteras conectadas
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Consulta saldos reales en Ethereum, BNB Smart Chain, Polygon, Bitcoin y Solana sin entregar tus claves privadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenP2pMarket}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Ir al mercado P2P
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenConnectModal}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Conectar billetera
          </button>
        </div>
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

      {/* Combined On-Chain Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Saldo total on-chain ({currency})
            </p>
            <p className="mt-2 font-mono tabular-nums text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {formatFiat(totalOnChainUsd * fx, currency)}
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Suma verificada de {wallets.length}{' '}
              {wallets.length === 1 ? 'billetera conectada' : 'billeteras conectadas'} (ETH, BNB, POL, USDC, BTC, SOL).
            </p>
          </div>
          <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs text-slate-500 dark:text-slate-400">
            Nunca solicitamos ni almacenamos frases semilla, contraseñas de billetera ni claves privadas.
          </div>
        </section>

        <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Mis billeteras externas
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Ethereum · BSC · Polygon · Bitcoin · Solana
            </span>
          </div>

          {wallets.length === 0 ? (
            <div className="py-10 text-center">
              <Wallet className="mx-auto h-7 w-7 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Aún no has conectado ninguna billetera externa
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Conecta MetaMask, Trust Wallet, Coinbase Wallet, Binance Web3, Phantom o pega una dirección pública compatible.
              </p>
              <button
                type="button"
                onClick={onOpenConnectModal}
                className="mt-4 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Conectar mi primera billetera
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {wallets.map((wallet) => {
                const balances = walletBalances[wallet.walletId] ?? [];
                const isLoading = Boolean(loadingWalletIds[wallet.walletId]);
                const walletUsd = balances.reduce((acc, b) => {
                  const p = priceMap.get(b.symbol as AssetSymbol)?.priceUsd ?? 0;
                  return acc + b.amount * p;
                }, 0);

                return (
                  <div
                    key={wallet.walletId}
                    className="py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <CoinIcon
                        symbol={NETWORK_META[wallet.network].nativeSymbol as AssetSymbol}
                        size={34}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {wallet.label}
                          </p>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {NETWORK_META[wallet.network].label} ·{' '}
                            {wallet.connectionType === 'injected' ? wallet.providerName : 'Solo lectura'}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                          <span>{shortenAddress(wallet.address, 8, 6)}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(wallet.walletId, wallet.address)}
                            aria-label="Copiar dirección"
                            className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            {copiedId === wallet.walletId ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <a
                            href={getExplorerUrl(wallet.network, wallet.address)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Ver en explorador"
                            className="hover:text-slate-900 dark:hover:text-white"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-left sm:text-right">
                        <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                          {isLoading ? 'Consultando…' : formatFiat(walletUsd * fx, currency)}
                        </p>
                        <p className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                          {balances.length > 0
                            ? balances
                                .filter((b) => b.amount > 0 || b.symbol === NETWORK_META[wallet.network].nativeSymbol)
                                .map((b) => `${formatCrypto(b.amount, b.symbol as AssetSymbol)} ${b.symbol}`)
                                .join(' · ')
                            : 'Sin saldo detectado'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={() => void onRefreshWallet(wallet)}
                          aria-label="Actualizar saldo"
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRemoveWallet(wallet)}
                          aria-label="Desconectar billetera"
                          className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Direct EVM transfer card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Envío directo EVM firmado desde tu billetera
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Autoriza transferencias nativas (ETH, BNB o POL) directamente en tu extensión. La operación no se ejecuta sin tu confirmación explícita.
          </p>

          {injectedEvmWallets.length === 0 ? (
            <div className="mt-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-5 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Conecta una extensión EVM para firmar envíos directos
              </p>
              <button
                type="button"
                onClick={onOpenConnectModal}
                className="mt-3 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Conectar billetera
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Red de envío
                  </label>
                  <select
                    value={sendNetwork}
                    onChange={(e) => setSendNetwork(e.target.value as EvmSendNetwork)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="ethereum">Ethereum (ETH)</option>
                    <option value="bsc">BNB Smart Chain (BNB)</option>
                    <option value="polygon">Polygon (POL)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Desde mi billetera
                  </label>
                  <select
                    value={sendFromAddr || injectedEvmWallets[0]?.address || ''}
                    onChange={(e) => setSendFromAddr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 font-mono text-xs text-slate-900 dark:text-white"
                  >
                    {injectedEvmWallets.map((w) => (
                      <option key={w.walletId} value={w.address}>
                        {w.label} ({shortenAddress(w.address, 6, 4)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Dirección de destino ({NETWORK_META[sendNetwork].label})
                </label>
                <input
                  type="text"
                  value={sendToAddr}
                  onChange={(e) => setSendToAddr(e.target.value)}
                  placeholder="0x..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Cantidad ({NETWORK_META[sendNetwork].nativeSymbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={sendAmount}
                  onChange={(e) => {
                    if (/^[0-9]*[.,]?[0-9]*$/.test(e.target.value)) setSendAmount(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="button"
                disabled={sending}
                onClick={() => void handleDirectSend()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Firmar envío en {NETWORK_META[sendNetwork].label}
              </button>

              {txHash && getExplorerTxUrl(txNetwork, txHash) !== '#' && (
                <a
                  href={getExplorerTxUrl(txNetwork, txHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 underline"
                >
                  Ver transacción en el explorador
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Intercambia entre personas (P2P)
            </h2>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Usa tus billeteras conectadas para publicar ofertas, negociar contrapropuestas, verificar hashes de transacción directamente en la blockchain y construir tu reputación global.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenP2pMarket}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white px-4 py-2.5 text-sm font-semibold text-white dark:text-slate-900 cursor-pointer"
          >
            Explorar ofertas P2P
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>
      </div>
    </div>
  );
}
