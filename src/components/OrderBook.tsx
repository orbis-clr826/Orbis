import {useEffect, useState} from 'react';
import type {AssetSymbol, FiatCurrency, OrderBookData} from '../types';
import {formatCrypto, formatFiat} from '../lib/format';

interface OrderBookProps {
  symbol: AssetSymbol;
  currency: FiatCurrency;
  eurRate: number;
  onSelectPrice?: (usdPrice: number) => void;
}

export function OrderBook({symbol, currency, eurRate, onSelectPrice}: OrderBookProps) {
  const [data, setData] = useState<OrderBookData | null>(null);
  const fx = currency === 'EUR' ? eurRate : 1;

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch(`/api/orderbook/${symbol}`)
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((json: OrderBookData) => {
          if (active) setData(json);
        })
        .catch(() => {
          // keep previous snapshot silently
        });
    };
    load();
    const timer = window.setInterval(load, 25000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [symbol]);

  const maxTotal = data
    ? Math.max(
        ...data.asks.map((r) => r.totalUsd),
        ...data.bids.map((r) => r.totalUsd),
        1
      )
    : 1;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Libro de referencia ({symbol})
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Profundidad orientativa basada en precio actual
        </span>
      </div>

      {!data ? (
        <div className="mt-4 h-44 rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
      ) : (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {/* Bids (Compra) */}
          <div>
            <div className="grid grid-cols-3 text-xs font-medium text-slate-500 dark:text-slate-400 pb-2">
              <span>Precio ({currency})</span>
              <span className="text-right">Cantidad</span>
              <span className="text-right">Total</span>
            </div>
            <div className="space-y-1">
              {data.bids.map((row, idx) => {
                const widthPct = Math.max(8, Math.round((row.totalUsd / maxTotal) * 100));
                return (
                  <button
                    key={`bid-${idx}`}
                    type="button"
                    onClick={() => onSelectPrice?.(row.price)}
                    className="relative grid w-full grid-cols-3 items-center rounded px-2 py-1.5 text-left font-mono tabular-nums text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer overflow-hidden"
                  >
                    <span
                      className="absolute inset-y-0 right-0 bg-emerald-500/10 dark:bg-emerald-500/15 pointer-events-none"
                      style={{width: `${widthPct}%`}}
                    />
                    <span className="relative text-emerald-700 dark:text-emerald-400 font-medium">
                      {formatFiat(row.price * fx, currency)}
                    </span>
                    <span className="relative text-right text-slate-700 dark:text-slate-300">
                      {formatCrypto(row.amount, symbol)}
                    </span>
                    <span className="relative text-right text-slate-500 dark:text-slate-400">
                      {formatFiat(row.totalUsd * fx, currency, 0)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Asks (Venta) */}
          <div>
            <div className="grid grid-cols-3 text-xs font-medium text-slate-500 dark:text-slate-400 pb-2">
              <span>Precio ({currency})</span>
              <span className="text-right">Cantidad</span>
              <span className="text-right">Total</span>
            </div>
            <div className="space-y-1">
              {data.asks.map((row, idx) => {
                const widthPct = Math.max(8, Math.round((row.totalUsd / maxTotal) * 100));
                return (
                  <button
                    key={`ask-${idx}`}
                    type="button"
                    onClick={() => onSelectPrice?.(row.price)}
                    className="relative grid w-full grid-cols-3 items-center rounded px-2 py-1.5 text-left font-mono tabular-nums text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer overflow-hidden"
                  >
                    <span
                      className="absolute inset-y-0 right-0 bg-rose-500/10 dark:bg-rose-500/15 pointer-events-none"
                      style={{width: `${widthPct}%`}}
                    />
                    <span className="relative text-rose-700 dark:text-rose-400 font-medium">
                      {formatFiat(row.price * fx, currency)}
                    </span>
                    <span className="relative text-right text-slate-700 dark:text-slate-300">
                      {formatCrypto(row.amount, symbol)}
                    </span>
                    <span className="relative text-right text-slate-500 dark:text-slate-400">
                      {formatFiat(row.totalUsd * fx, currency, 0)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
