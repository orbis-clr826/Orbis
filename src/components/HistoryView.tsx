import {useMemo, useState} from 'react';
import {Check, Download, History, Loader2, X} from 'lucide-react';
import type {
  FiatCurrency,
  LimitOrderDoc,
  MarketPrice,
  TransactionDoc,
  TransactionType,
} from '../types';
import {
  exportRowsToCsv,
  formatCrypto,
  formatFiat,
  formatRate,
  formatTimestamp,
} from '../lib/format';
import {cancelLimitOrder, fillLimitOrder} from '../lib/exchange';
import {CoinIcon} from './CoinIcon';

interface HistoryViewProps {
  transactions: TransactionDoc[];
  orders: LimitOrderDoc[];
  prices: MarketPrice[];
  currency: FiatCurrency;
  eurRate: number;
  userUid: string | null;
  onRequireAuth: () => void;
}

const TX_LABELS: Record<TransactionType, string> = {
  swap: 'Intercambio',
  deposit: 'Recarga virtual',
  limit_fill: 'Orden límite ejecutada',
  limit_cancel: 'Reembolso de orden',
};

const ORDER_STATUS_LABELS: Record<LimitOrderDoc['status'], string> = {
  open: 'Abierta',
  filled: 'Ejecutada',
  cancelled: 'Cancelada',
};

export function HistoryView({
  transactions,
  orders,
  prices,
  currency,
  eurRate,
  userUid,
  onRequireAuth,
}: HistoryViewProps) {
  const [subTab, setSubTab] = useState<'transactions' | 'orders'>('transactions');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  const fx = currency === 'EUR' ? eurRate : 1;

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => typeFilter === 'all' || t.type === typeFilter);
  }, [transactions, typeFilter]);

  const priceBySymbol = useMemo(() => new Map(prices.map((p) => [p.symbol, p])), [prices]);

  const handleExport = () => {
    exportRowsToCsv(
      'orbis-historial.csv',
      ['Fecha', 'Tipo', 'Origen', 'Cantidad origen', 'Destino', 'Cantidad destino', 'Tasa', `Comisión (${currency})`],
      filteredTx.map((tx) => [
        formatTimestamp(tx.createdAt),
        TX_LABELS[tx.type] || tx.type,
        tx.fromSymbol,
        tx.fromAmount,
        tx.toSymbol,
        tx.toAmount,
        tx.rate,
        (tx.feeUsd * fx).toFixed(2),
      ])
    );
  };

  const handleCancelOrder = async (order: LimitOrderDoc) => {
    if (!userUid) return;
    setBusyOrderId(order.orderId);
    setActionMsg(null);
    try {
      await cancelLimitOrder(userUid, order);
      setActionMsg({
        kind: 'ok',
        text: `Orden cancelada. Se devolvieron ${formatCrypto(order.fromAmount, order.fromSymbol)} ${order.fromSymbol} a tu saldo.`,
      });
    } catch (err) {
      setActionMsg({
        kind: 'err',
        text: err instanceof Error && !err.message.startsWith('{') ? err.message : 'No se pudo cancelar la orden.',
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleFillOrder = async (order: LimitOrderDoc) => {
    if (!userUid) return;
    const fromPrice = priceBySymbol.get(order.fromSymbol)?.priceUsd ?? 1;
    setBusyOrderId(order.orderId);
    setActionMsg(null);
    try {
      await fillLimitOrder(userUid, order, fromPrice);
      setActionMsg({
        kind: 'ok',
        text: `Orden ejecutada. Recibiste ${formatCrypto(order.estimatedToAmount, order.toSymbol)} ${order.toSymbol}.`,
      });
    } catch (err) {
      setActionMsg({
        kind: 'err',
        text: err instanceof Error && !err.message.startsWith('{') ? err.message : 'No se pudo ejecutar la orden.',
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  if (!userUid) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-2xl mx-auto">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400">
          <History className="h-6 w-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Historial de operaciones
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
          Inicia sesión para consultar todos tus intercambios completados y gestionar tus órdenes límite abiertas.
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
            Historial y órdenes
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Registro permanente de intercambios, recargas y órdenes límite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setSubTab('transactions')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                subTab === 'transactions'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Intercambios ({transactions.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('orders')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                subTab === 'orders'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Órdenes límite ({orders.filter((o) => o.status === 'open').length} abiertas)
            </button>
          </div>

          {subTab === 'transactions' && filteredTx.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          )}
        </div>
      </div>

      {actionMsg && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            actionMsg.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {subTab === 'transactions' ? (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center gap-1.5 px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            {[
              {id: 'all' as const, label: 'Todos'},
              {id: 'swap' as const, label: 'Intercambios'},
              {id: 'limit_fill' as const, label: 'Órdenes ejecutadas'},
              {id: 'deposit' as const, label: 'Recargas'},
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  typeFilter === f.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Operación</th>
                  <th className="py-3 px-4">Movimiento</th>
                  <th className="py-3 px-4 text-right hidden md:table-cell">Tasa</th>
                  <th className="py-3 px-4 text-right hidden sm:table-cell">Comisión</th>
                  <th className="py-3 px-5 text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredTx.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                      Todavía no hay movimientos en esta categoría.
                    </td>
                  </tr>
                ) : (
                  filteredTx.map((tx) => (
                    <tr key={tx.txId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <CoinIcon symbol={tx.toSymbol} size={26} />
                          <div>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {TX_LABELS[tx.type] || tx.type}
                            </p>
                            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              {tx.fromSymbol} → {tx.toSymbol}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs sm:text-sm">
                        <span className="text-slate-500 dark:text-slate-400">
                          -{formatCrypto(tx.fromAmount, tx.fromSymbol)} {tx.fromSymbol === 'VIRTUAL' ? 'Virtual' : tx.fromSymbol}
                        </span>
                        <span className="mx-2 text-slate-300 dark:text-slate-600">/</span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          +{formatCrypto(tx.toAmount, tx.toSymbol)} {tx.toSymbol}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 hidden md:table-cell">
                        {tx.type === 'deposit' ? '—' : formatRate(tx.rate)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                        {tx.feeUsd > 0 ? formatFiat(tx.feeUsd * fx, currency) : '—'}
                      </td>
                      <td className="py-3.5 px-5 text-right text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatTimestamp(tx.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Par</th>
                  <th className="py-3 px-4 text-right">Reservado</th>
                  <th className="py-3 px-4 text-right">Tasa objetivo</th>
                  <th className="py-3 px-4 text-right hidden md:table-cell">Tasa actual</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                      No has creado ninguna orden límite todavía.
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => {
                    const fromPrice = priceBySymbol.get(order.fromSymbol)?.priceUsd ?? 0;
                    const toPrice = priceBySymbol.get(order.toSymbol)?.priceUsd ?? 1;
                    const currentRate = toPrice > 0 ? fromPrice / toPrice : 0;
                    const targetReached = order.status === 'open' && currentRate >= order.targetRate;
                    const busy = busyOrderId === order.orderId;

                    return (
                      <tr key={order.orderId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2.5">
                            <CoinIcon symbol={order.toSymbol} size={26} />
                            <div>
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {order.fromSymbol} → {order.toSymbol}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {formatTimestamp(order.createdAt)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100">
                          {formatCrypto(order.fromAmount, order.fromSymbol)} {order.fromSymbol}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-sm text-slate-700 dark:text-slate-300">
                          {formatRate(order.targetRate)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 hidden md:table-cell">
                          {formatRate(currentRate)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium">
                          <span
                            className={
                              order.status === 'open'
                                ? targetReached
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                                : order.status === 'filled'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {targetReached ? 'Lista para ejecutar' : ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          {order.status === 'open' ? (
                            <div className="inline-flex items-center gap-2">
                              {targetReached && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleFillOrder(order)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                                >
                                  {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                                  Ejecutar
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleCancelOrder(order)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 cursor-pointer disabled:opacity-50"
                              >
                                <X className="h-3 w-3" />
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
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
    </div>
  );
}
