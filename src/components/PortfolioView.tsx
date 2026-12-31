import {useMemo, useState} from 'react';
import {Cell, Pie, PieChart, ResponsiveContainer, Tooltip} from 'recharts';
import {ArrowDownRight, ArrowUpRight, Download, Loader2, Plus, Wallet} from 'lucide-react';
import type {AssetSymbol, FiatCurrency, MarketPrice} from '../types';
import {exportRowsToCsv, formatCrypto, formatFiat, formatPercent} from '../lib/format';
import {depositVirtualUsdc} from '../lib/exchange';
import {CoinIcon} from './CoinIcon';

interface PortfolioViewProps {
  prices: MarketPrice[];
  balances: Record<AssetSymbol, number>;
  currency: FiatCurrency;
  eurRate: number;
  userUid: string | null;
  onRequireAuth: () => void;
  onTradeAsset: (symbol: AssetSymbol) => void;
}

export function PortfolioView({
  prices,
  balances,
  currency,
  eurRate,
  userUid,
  onRequireAuth,
  onTradeAsset,
}: PortfolioViewProps) {
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState('10000');
  const [depositing, setDepositing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fx = currency === 'EUR' ? eurRate : 1;

  const holdings = useMemo(() => {
    return prices
      .map((asset) => {
        const qty = userUid ? balances[asset.symbol] ?? 0 : 0;
        const valueUsd = qty * asset.priceUsd;
        const prevValueUsd = valueUsd / (1 + asset.change24h / 100);
        const delta24hUsd = valueUsd - prevValueUsd;
        return {
          asset,
          qty,
          valueUsd,
          valueFiat: valueUsd * fx,
          delta24hUsd,
        };
      })
      .sort((a, b) => b.valueUsd - a.valueUsd);
  }, [prices, balances, fx, userUid]);

  const totalUsd = useMemo(() => holdings.reduce((acc, row) => acc + row.valueUsd, 0), [holdings]);
  const totalDelta24hUsd = useMemo(
    () => holdings.reduce((acc, row) => acc + row.delta24hUsd, 0),
    [holdings]
  );
  const totalDeltaPct = totalUsd > 0 ? (totalDelta24hUsd / (totalUsd - totalDelta24hUsd)) * 100 : 0;

  const pieData = holdings
    .filter((h) => h.valueUsd > 1)
    .map((h) => ({
      name: h.asset.symbol,
      fullName: h.asset.name,
      value: Number(h.valueFiat.toFixed(2)),
      color: h.asset.color,
      pct: totalUsd > 0 ? (h.valueUsd / totalUsd) * 100 : 0,
    }));

  const handleExport = () => {
    exportRowsToCsv(
      'orbis-portafolio.csv',
      ['Moneda', 'Símbolo', 'Cantidad', `Precio (${currency})`, `Valor (${currency})`, 'Asignación (%)'],
      holdings.map((h) => [
        h.asset.name,
        h.asset.symbol,
        h.qty,
        (h.asset.priceUsd * fx).toFixed(4),
        h.valueFiat.toFixed(2),
        totalUsd > 0 ? ((h.valueUsd / totalUsd) * 100).toFixed(2) : '0.00',
      ])
    );
  };

  const handleDeposit = async () => {
    if (!userUid) return;
    const parsed = parseFloat(depositAmount.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 50000) {
      setFeedback('Ingresa un monto entre 1 y 50.000 USDC.');
      return;
    }
    setDepositing(true);
    setFeedback(null);
    try {
      await depositVirtualUsdc(userUid, parsed);
      setDepositOpen(false);
      setFeedback(`Se acreditaron ${formatCrypto(parsed, 'USDC')} USDC virtuales en tu billetera.`);
    } catch {
      setFeedback('No se pudo realizar la recarga. Intenta nuevamente.');
    } finally {
      setDepositing(false);
    }
  };

  if (!userUid) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-2xl mx-auto">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400">
          <Wallet className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Tu portafolio personal
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
          Inicia sesión con tu cuenta para acceder a tu billetera virtual persistente con 25.000 USDC, 0,15 BTC, 2,5 ETH y 15 SOL de práctica.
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
            Portafolio
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Resumen en vivo de tus saldos virtuales y distribución por activo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setDepositOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 px-4 py-2 text-sm font-medium text-white transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Recargar USDC
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Summary + Allocation chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Valor total estimado ({currency})
            </p>
            <p className="mt-2 font-mono tabular-nums text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {formatFiat(totalUsd * fx, currency)}
            </p>
            <div className="mt-2 flex items-center gap-1.5 font-mono tabular-nums text-sm font-medium">
              <span
                className={`inline-flex items-center gap-0.5 ${
                  totalDelta24hUsd >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {totalDelta24hUsd >= 0 ? (
                  <ArrowUpRight className="h-4 w-4" />
                ) : (
                  <ArrowDownRight className="h-4 w-4" />
                )}
                {formatFiat(Math.abs(totalDelta24hUsd * fx), currency)} ({formatPercent(totalDeltaPct)})
              </span>
              <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
                últimas 24 h
              </span>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4 border-t border-slate-100 dark:border-slate-800 pt-5">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Activos con saldo</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                {holdings.filter((h) => h.qty > 0.000001).length} / {prices.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Mayor posición</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                {pieData[0]?.name || '—'}
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Distribución del portafolio
          </h2>
          {pieData.length === 0 ? (
            <div className="mt-6 flex h-44 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              Aún no tienes saldos positivos. Recarga USDC virtual para comenzar.
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => formatFiat(Number(val), currency)}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                        fontFamily: 'IBM Plex Mono',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-3">
                {pieData.slice(0, 5).map((item) => (
                  <div key={item.name} className="flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{backgroundColor: item.color}}
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.fullName}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 shrink-0">
                      {item.pct.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Holdings table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Mis activos
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Activo</th>
                <th className="py-3 px-4 text-right">Cantidad</th>
                <th className="py-3 px-4 text-right hidden sm:table-cell">Precio ({currency})</th>
                <th className="py-3 px-4 text-right">Valor ({currency})</th>
                <th className="py-3 px-4 text-right hidden md:table-cell">Peso</th>
                <th className="py-3 px-5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {holdings.map(({asset, qty, valueFiat, valueUsd}) => {
                const weight = totalUsd > 0 ? (valueUsd / totalUsd) * 100 : 0;
                return (
                  <tr
                    key={asset.symbol}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <CoinIcon symbol={asset.symbol} size={30} />
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {asset.name}
                          </p>
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {asset.symbol}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100">
                      {formatCrypto(qty, asset.symbol)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-sm text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                      {formatFiat(asset.priceUsd * fx, currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {formatFiat(valueFiat, currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 hidden md:table-cell">
                      {weight.toFixed(1)}%
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onTradeAsset(asset.symbol)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-blue-700 hover:text-white hover:border-blue-700 dark:hover:bg-blue-600 dark:hover:border-blue-600 transition-colors cursor-pointer"
                      >
                        Intercambiar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Deposit virtual funds modal */}
      {depositOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Recargar USDC virtual
            </h2>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Añade fondos ficticios de práctica a tu cuenta (máximo 50.000 USDC por recarga). No se realiza ningún cargo real.
            </p>

            <div className="mt-4">
              <label
                htmlFor="deposit-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Cantidad (USDC)
              </label>
              <input
                id="deposit-amount"
                type="text"
                inputMode="decimal"
                value={depositAmount}
                onChange={(e) => {
                  if (/^[0-9]*[.,]?[0-9]*$/.test(e.target.value)) setDepositAmount(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="mt-2 flex items-center gap-1.5">
                {['1000', '5000', '10000', '25000'].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setDepositAmount(val)}
                    className="flex-1 rounded py-1 text-xs font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    {Number(val).toLocaleString('es-ES')}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDepositOpen(false)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={depositing}
                onClick={handleDeposit}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                {depositing && <Loader2 className="h-4 w-4 animate-spin" />}
                Acreditar saldo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
