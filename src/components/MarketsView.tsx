import {useMemo, useState} from 'react';
import {ArrowDownRight, ArrowUpDown, ArrowUpRight, Search} from 'lucide-react';
import type {AssetCategory, AssetSymbol, FiatCurrency, MarketPrice} from '../types';
import {formatCompactFiat, formatFiat, formatPercent} from '../lib/format';
import {CoinIcon} from './CoinIcon';

interface MarketsViewProps {
  prices: MarketPrice[];
  currency: FiatCurrency;
  eurRate: number;
  onTradeAsset: (symbol: AssetSymbol) => void;
}

type SortKey = 'marketCapUsd' | 'priceUsd' | 'change24h' | 'volume24hUsd';

function Sparkline({values, positive}: {values: number[]; positive: boolean}) {
  if (!values || values.length < 2) return <div className="h-8 w-24" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const width = 96;
  const height = 28;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((v - min) / span) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <polyline
        fill="none"
        stroke={positive ? '#059669' : '#DC2626'}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function MarketsView({prices, currency, eurRate, onTradeAsset}: MarketsViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'Todos' | AssetCategory>('Todos');
  const [sortKey, setSortKey] = useState<SortKey>('marketCapUsd');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const fx = currency === 'EUR' ? eurRate : 1;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prices
      .filter((item) => {
        if (category !== 'Todos' && item.category !== category) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.symbol.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const diff = a[sortKey] - b[sortKey];
        return sortDir === 'desc' ? -diff : diff;
      });
  }, [prices, search, category, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            Mercados disponibles
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Cotizaciones actualizadas para los principales pares virtuales en {currency}.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar moneda..."
              className="w-full sm:w-56 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
            role="group"
            aria-label="Filtrar por categoría"
          >
            {(['Todos', 'Capa 1', 'Stablecoins', 'DeFi'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === cat
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">Activo</th>
                <th className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('priceUsd')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Precio ({currency})
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('change24h')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    24 h
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-right hidden md:table-cell">
                  <button
                    type="button"
                    onClick={() => toggleSort('volume24hUsd')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Volumen 24 h
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-right hidden lg:table-cell">
                  <button
                    type="button"
                    onClick={() => toggleSort('marketCapUsd')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Capitalización
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-center hidden sm:table-cell">Tendencia 7 d</th>
                <th className="py-3.5 px-5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    No se encontraron monedas que coincidan con tu búsqueda.
                  </td>
                </tr>
              ) : (
                filtered.map((asset) => {
                  const positive = asset.change24h >= 0;
                  return (
                    <tr
                      key={asset.symbol}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <CoinIcon symbol={asset.symbol} size={32} />
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {asset.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {asset.symbol} · {asset.category}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 text-right font-mono tabular-nums text-sm font-medium text-slate-900 dark:text-slate-100">
                        {formatFiat(asset.priceUsd * fx, currency)}
                      </td>
                      <td className="py-4 px-4 text-right">
                        <span
                          className={`inline-flex items-center justify-end gap-0.5 font-mono tabular-nums text-sm font-medium ${
                            positive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {positive ? (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowDownRight className="h-3.5 w-3.5" />
                          )}
                          {formatPercent(asset.change24h)}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right font-mono tabular-nums text-sm text-slate-600 dark:text-slate-300 hidden md:table-cell">
                        {formatCompactFiat(asset.volume24hUsd * fx, currency)}
                      </td>
                      <td className="py-4 px-4 text-right font-mono tabular-nums text-sm text-slate-600 dark:text-slate-300 hidden lg:table-cell">
                        {formatCompactFiat(asset.marketCapUsd * fx, currency)}
                      </td>
                      <td className="py-4 px-4 hidden sm:table-cell">
                        <div className="flex justify-center">
                          <Sparkline values={asset.sparkline} positive={positive} />
                        </div>
                      </td>
                      <td className="py-4 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onTradeAsset(asset.symbol)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-blue-700 hover:text-white hover:border-blue-700 dark:hover:bg-blue-600 dark:hover:border-blue-600 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Intercambiar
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
    </div>
  );
}
