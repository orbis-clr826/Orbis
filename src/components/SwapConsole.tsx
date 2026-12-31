import {useEffect, useMemo, useState} from 'react';
import {ArrowUpDown, CheckCircle2, ChevronDown, Loader2} from 'lucide-react';
import {
  TRADING_FEE_RATE,
  type AssetSymbol,
  type FiatCurrency,
  type MarketPrice,
} from '../types';
import {formatCrypto, formatFiat, formatRate, roundAmount} from '../lib/format';
import {executeInstantSwap, placeLimitOrder} from '../lib/exchange';
import {CoinIcon} from './CoinIcon';

interface SwapConsoleProps {
  prices: MarketPrice[];
  balances: Record<AssetSymbol, number>;
  currency: FiatCurrency;
  eurRate: number;
  fromSymbol: AssetSymbol;
  toSymbol: AssetSymbol;
  onChangeFrom: (sym: AssetSymbol) => void;
  onChangeTo: (sym: AssetSymbol) => void;
  onSwapPair: () => void;
  userUid: string | null;
  onRequireAuth: () => void;
  onViewHistory: () => void;
  externalTargetUsdPrice?: number | null;
  onClearExternalTarget?: () => void;
  connectedWalletCount?: number;
  onOpenConnectWallet?: () => void;
  onOpenWalletsView?: () => void;
}

type ConsoleMode = 'swap' | 'limit';

interface ReceiptState {
  kind: 'swap' | 'limit';
  fromSymbol: AssetSymbol;
  fromAmount: number;
  toSymbol: AssetSymbol;
  toAmount: number;
  rate: number;
}

function AssetSelectButton({
  asset,
  prices,
  balances,
  isSignedIn,
  onSelect,
  disabledSymbol,
}: {
  asset: MarketPrice;
  prices: MarketPrice[];
  balances: Record<AssetSymbol, number>;
  isSignedIn: boolean;
  onSelect: (symbol: AssetSymbol) => void;
  disabledSymbol?: AssetSymbol;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <CoinIcon symbol={asset.symbol} size={22} />
        <span>{asset.symbol}</span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute right-0 mt-1.5 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl z-40 max-h-72 overflow-y-auto">
            {prices.map((item) => {
              const isSelected = item.symbol === asset.symbol;
              const isOther = item.symbol === disabledSymbol;
              return (
                <button
                  key={item.symbol}
                  type="button"
                  disabled={isOther}
                  onClick={() => {
                    onSelect(item.symbol);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-slate-800'
                      : isOther
                        ? 'opacity-40 cursor-not-allowed'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CoinIcon symbol={item.symbol} size={24} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                        {item.symbol}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.name}
                      </p>
                    </div>
                  </div>
                  {isSignedIn && (
                    <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 ml-2">
                      {formatCrypto(balances[item.symbol] ?? 0, item.symbol)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export function SwapConsole({
  prices,
  balances,
  currency,
  eurRate,
  fromSymbol,
  toSymbol,
  onChangeFrom,
  onChangeTo,
  onSwapPair,
  userUid,
  onRequireAuth,
  onViewHistory,
  externalTargetUsdPrice,
  onClearExternalTarget,
  connectedWalletCount = 0,
  onOpenConnectWallet,
  onOpenWalletsView,
}: SwapConsoleProps) {
  const [mode, setMode] = useState<ConsoleMode>('swap');
  const [amountInput, setAmountInput] = useState<string>('1000');
  const [targetRateInput, setTargetRateInput] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);

  const fromAsset = useMemo(
    () => prices.find((p) => p.symbol === fromSymbol) ?? prices[0],
    [prices, fromSymbol]
  );
  const toAsset = useMemo(
    () => prices.find((p) => p.symbol === toSymbol) ?? prices[1],
    [prices, toSymbol]
  );

  const fx = currency === 'EUR' ? eurRate : 1;
  const spotRate = fromAsset && toAsset && toAsset.priceUsd > 0 ? fromAsset.priceUsd / toAsset.priceUsd : 0;

  useEffect(() => {
    if (spotRate > 0 && mode === 'limit' && !targetRateInput) {
      setTargetRateInput(roundAmount(spotRate * 1.02, spotRate >= 100 ? 2 : 6).toString());
    }
  }, [mode, spotRate, targetRateInput]);

  useEffect(() => {
    setTargetRateInput('');
    setErrorMsg(null);
  }, [fromSymbol, toSymbol]);

  useEffect(() => {
    if (externalTargetUsdPrice && toAsset && fromAsset) {
      setMode('limit');
      const suggestedRate =
        toAsset.symbol === 'USDC'
          ? externalTargetUsdPrice / toAsset.priceUsd
          : fromAsset.priceUsd / externalTargetUsdPrice;
      if (Number.isFinite(suggestedRate) && suggestedRate > 0) {
        setTargetRateInput(roundAmount(suggestedRate, suggestedRate >= 100 ? 2 : 6).toString());
      }
      onClearExternalTarget?.();
    }
  }, [externalTargetUsdPrice, fromAsset, toAsset, onClearExternalTarget]);

  if (!fromAsset || !toAsset) return null;

  const availableBalance = userUid ? balances[fromAsset.symbol] ?? 0 : 0;
  const parsedAmount = parseFloat(amountInput.replace(',', '.'));
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;

  const parsedTargetRate = parseFloat(targetRateInput.replace(',', '.'));
  const effectiveRate =
    mode === 'limit' && Number.isFinite(parsedTargetRate) && parsedTargetRate > 0
      ? parsedTargetRate
      : spotRate;

  const grossReceive = validAmount * effectiveRate;
  const netReceive = grossReceive * (1 - TRADING_FEE_RATE);
  const fromValueFiat = validAmount * fromAsset.priceUsd * fx;
  const feeFiat = fromValueFiat * TRADING_FEE_RATE;
  const hasInsufficient = Boolean(userUid) && validAmount > availableBalance + 1e-10;

  const applyFraction = (fraction: number) => {
    setErrorMsg(null);
    if (!userUid) return;
    const raw = availableBalance * fraction;
    const decimals = fromAsset.symbol === 'USDC' ? 2 : fromAsset.symbol === 'BTC' ? 6 : 4;
    setAmountInput(String(roundAmount(raw, decimals)));
  };

  const applyTargetMultiplier = (multiplier: number) => {
    if (spotRate <= 0) return;
    const val = spotRate * multiplier;
    setTargetRateInput(String(roundAmount(val, val >= 100 ? 2 : 6)));
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    setReceipt(null);

    if (!userUid) {
      onRequireAuth();
      return;
    }
    if (validAmount <= 0) {
      setErrorMsg('Ingresa un monto válido mayor a cero.');
      return;
    }
    if (hasInsufficient) {
      setErrorMsg(`Saldo insuficiente de ${fromAsset.symbol}.`);
      return;
    }
    if (mode === 'limit' && (!Number.isFinite(parsedTargetRate) || parsedTargetRate <= 0)) {
      setErrorMsg('Define una tasa objetivo válida para tu orden límite.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'swap') {
        const result = await executeInstantSwap({
          uid: userUid,
          fromAsset,
          toAsset,
          fromAmount: validAmount,
        });
        setReceipt({
          kind: 'swap',
          fromSymbol: fromAsset.symbol,
          fromAmount: validAmount,
          toSymbol: toAsset.symbol,
          toAmount: result.toAmount,
          rate: result.rate,
        });
        setAmountInput('');
      } else {
        await placeLimitOrder({
          uid: userUid,
          fromSymbol: fromAsset.symbol,
          toSymbol: toAsset.symbol,
          fromAmount: validAmount,
          targetRate: parsedTargetRate,
        });
        setReceipt({
          kind: 'limit',
          fromSymbol: fromAsset.symbol,
          fromAmount: validAmount,
          toSymbol: toAsset.symbol,
          toAmount: roundAmount(validAmount * parsedTargetRate * (1 - TRADING_FEE_RATE), 8),
          rate: parsedTargetRate,
        });
        setAmountInput('');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'No se pudo completar la operación. Intenta nuevamente.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
      {/* Mode toggle */}
      <div
        className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
        role="tablist"
        aria-label="Tipo de orden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'swap'}
          onClick={() => {
            setMode('swap');
            setErrorMsg(null);
            setReceipt(null);
          }}
          className={`rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
            mode === 'swap'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Intercambio
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'limit'}
          onClick={() => {
            setMode('limit');
            setErrorMsg(null);
            setReceipt(null);
          }}
          className={`rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
            mode === 'limit'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Orden límite
        </button>
      </div>

      {/* From input */}
      <div className="mt-5">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
          <span>Pagas</span>
          {userUid && (
            <span className="font-mono tabular-nums">
              Disponible: {formatCrypto(availableBalance, fromAsset.symbol)} {fromAsset.symbol}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 px-3.5 py-3 focus-within:ring-2 focus-within:ring-blue-600">
          <input
            type="text"
            inputMode="decimal"
            value={amountInput}
            onChange={(e) => {
              const next = e.target.value;
              if (/^[0-9]*[.,]?[0-9]*$/.test(next)) {
                setAmountInput(next);
                setErrorMsg(null);
                setReceipt(null);
              }
            }}
            placeholder="0.00"
            aria-label={`Cantidad de ${fromAsset.symbol} a intercambiar`}
            className="w-full min-w-0 bg-transparent font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <AssetSelectButton
            asset={fromAsset}
            prices={prices}
            balances={balances}
            isSignedIn={Boolean(userUid)}
            onSelect={onChangeFrom}
            disabledSymbol={toAsset.symbol}
          />
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
            ≈ {formatFiat(fromValueFiat, currency)}
          </span>
          {userUid && (
            <div className="flex items-center gap-1">
              {[
                {label: '25%', f: 0.25},
                {label: '50%', f: 0.5},
                {label: '75%', f: 0.75},
                {label: 'Máx', f: 1},
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => applyFraction(btn.f)}
                  className="rounded px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Flip button */}
      <div className="relative my-3 flex items-center justify-center">
        <div className="h-px w-full bg-slate-200 dark:bg-slate-800" />
        <button
          type="button"
          onClick={onSwapPair}
          aria-label="Invertir par de monedas"
          className="absolute flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:border-blue-300 transition-colors cursor-pointer"
        >
          <ArrowUpDown className="h-4 w-4" />
        </button>
      </div>

      {/* Limit target rate control */}
      {mode === 'limit' && (
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span>Tasa objetivo (1 {fromAsset.symbol} en {toAsset.symbol})</span>
            <span className="font-mono tabular-nums">Actual: {formatRate(spotRate)}</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-blue-600">
            <input
              type="text"
              inputMode="decimal"
              value={targetRateInput}
              onChange={(e) => {
                const next = e.target.value;
                if (/^[0-9]*[.,]?[0-9]*$/.test(next)) {
                  setTargetRateInput(next);
                  setErrorMsg(null);
                }
              }}
              aria-label="Tasa objetivo de intercambio"
              className="w-full min-w-0 bg-transparent font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-white focus:outline-none"
            />
            <span className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
              {toAsset.symbol}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            {[
              {label: '-5%', m: 0.95},
              {label: '-2%', m: 0.98},
              {label: '+2%', m: 1.02},
              {label: '+5%', m: 1.05},
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyTargetMultiplier(preset.m)}
                className="flex-1 rounded py-1 text-[11px] font-mono font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* To output */}
      <div>
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
          <span>{mode === 'limit' ? 'Recibirás estimado' : 'Recibes'}</span>
          {userUid && (
            <span className="font-mono tabular-nums">
              Saldo: {formatCrypto(balances[toAsset.symbol] ?? 0, toAsset.symbol)} {toAsset.symbol}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 px-3.5 py-3">
          <div className="w-full min-w-0 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white truncate">
            {netReceive > 0 ? formatCrypto(netReceive, toAsset.symbol) : '0'}
          </div>
          <AssetSelectButton
            asset={toAsset}
            prices={prices}
            balances={balances}
            isSignedIn={Boolean(userUid)}
            onSelect={onChangeTo}
            disabledSymbol={fromAsset.symbol}
          />
        </div>

        <p className="mt-2 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
          ≈ {formatFiat(netReceive * toAsset.priceUsd * fx, currency)}
        </p>
      </div>

      {/* Transparent breakdown */}
      <dl className="mt-5 space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">Tasa de cambio</dt>
          <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
            1 {fromAsset.symbol} = {formatRate(effectiveRate)} {toAsset.symbol}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">Comisión (0,10%)</dt>
          <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
            {formatFiat(feeFiat, currency)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-500 dark:text-slate-400">Entorno</dt>
          <dd className="text-slate-700 dark:text-slate-300">Saldo virtual de práctica</dd>
        </div>
      </dl>

      {/* Error feedback */}
      {errorMsg && (
        <div
          role="alert"
          className="mt-4 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Confirmation receipt */}
      {receipt && (
        <div className="mt-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-3.5">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                {receipt.kind === 'swap' ? 'Intercambio completado' : 'Orden límite creada'}
              </p>
              <p className="mt-0.5 font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                {formatCrypto(receipt.fromAmount, receipt.fromSymbol)} {receipt.fromSymbol} →{' '}
                {formatCrypto(receipt.toAmount, receipt.toSymbol)} {receipt.toSymbol}
              </p>
              <button
                type="button"
                onClick={onViewHistory}
                className="mt-1.5 font-sans font-medium text-emerald-800 dark:text-emerald-300 underline underline-offset-2 cursor-pointer"
              >
                Ver en historial
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Primary action */}
      <button
        type="button"
        disabled={submitting || (Boolean(userUid) && (validAmount <= 0 || hasInsufficient))}
        onClick={handleSubmit}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 px-4 py-3 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        {!userUid
          ? 'Iniciar sesión para intercambiar'
          : hasInsufficient
            ? `Saldo insuficiente de ${fromAsset.symbol}`
            : mode === 'swap'
              ? `Intercambiar ${fromAsset.symbol} por ${toAsset.symbol}`
              : `Crear orden límite`}
      </button>

      {!userUid && (
        <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
          Al iniciar sesión recibirás una billetera virtual con 25.000 USDC, BTC, ETH y SOL para probar.
        </p>
      )}

      {(onOpenConnectWallet || onOpenWalletsView) && (
        <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-3.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            {connectedWalletCount > 0
              ? `${connectedWalletCount} ${connectedWalletCount === 1 ? 'billetera externa' : 'billeteras externas'}`
              : '¿Usas MetaMask, Phantom o Ledger?'}
          </span>
          <button
            type="button"
            onClick={() =>
              connectedWalletCount > 0 ? onOpenWalletsView?.() : onOpenConnectWallet?.()
            }
            className="font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {connectedWalletCount > 0 ? 'Intercambiar P2P' : 'Conectar'}
          </button>
        </div>
      )}
    </aside>
  );
}
