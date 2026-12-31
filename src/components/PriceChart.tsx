import {useEffect, useMemo, useState} from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {ArrowDownRight, ArrowUpRight} from 'lucide-react';
import type {ChartPoint, FiatCurrency, MarketPrice} from '../types';
import {formatCompactFiat, formatFiat, formatPercent} from '../lib/format';
import {CoinIcon} from './CoinIcon';

interface PriceChartProps {
  asset: MarketPrice;
  currency: FiatCurrency;
  eurRate: number;
  darkMode: boolean;
}

const TIMEFRAMES: {days: number; label: string}[] = [
  {days: 1, label: '24H'},
  {days: 7, label: '7D'},
  {days: 30, label: '30D'},
  {days: 90, label: '90D'},
  {days: 365, label: '1A'},
];

export function PriceChart({asset, currency, eurRate, darkMode}: PriceChartProps) {
  const [days, setDays] = useState<number>(7);
  const [points, setPoints] = useState<ChartPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [hoverPrice, setHoverPrice] = useState<number | null>(null);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);

  const fx = currency === 'EUR' ? eurRate : 1;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setHoverPrice(null);
    setHoverLabel(null);

    fetch(`/api/chart/${asset.coingeckoId}?days=${days}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Chart fetch failed'))))
      .then((json: {points?: ChartPoint[]}) => {
        if (!active) return;
        setPoints(Array.isArray(json.points) ? json.points : []);
      })
      .catch(() => {
        if (!active) return;
        const now = Date.now();
        const fallback = asset.sparkline.map((price, idx) => ({
          timestamp: now - (asset.sparkline.length - 1 - idx) * 3600 * 1000 * (days === 1 ? 1 : 6),
          price,
        }));
        setPoints(fallback);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [asset.coingeckoId, asset.sparkline, days]);

  const chartData = useMemo(() => {
    return points.map((p) => {
      const date = new Date(p.timestamp);
      const label =
        days <= 1
          ? date.toLocaleTimeString('es-ES', {hour: '2-digit', minute: '2-digit'})
          : date.toLocaleDateString('es-ES', {day: '2-digit', month: 'short'});
      return {
        timestamp: p.timestamp,
        label,
        price: Number((p.price * fx).toFixed(p.price < 10 ? 4 : 2)),
      };
    });
  }, [points, fx, days]);

  const periodDelta = useMemo(() => {
    if (days === 1 || chartData.length < 2) return asset.change24h;
    const first = chartData[0].price;
    const last = chartData[chartData.length - 1].price;
    if (first <= 0) return asset.change24h;
    return ((last - first) / first) * 100;
  }, [chartData, days, asset.change24h]);

  const isPositive = periodDelta >= 0;
  const strokeColor = isPositive ? '#059669' : '#DC2626';
  const currentPriceDisplay = (currency === 'EUR' ? asset.priceEur : asset.priceUsd);
  const shownPrice = hoverPrice !== null ? hoverPrice : currentPriceDisplay;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <CoinIcon symbol={asset.symbol} size={36} />
            <div>
              <div className="flex items-baseline gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {asset.name}
                </h1>
                <span className="font-mono text-sm text-slate-500 dark:text-slate-400">
                  {asset.symbol}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {asset.category} · Par de referencia {asset.symbol}/{currency}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-mono tabular-nums text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {formatFiat(shownPrice, currency)}
            </span>
            <span
              className={`inline-flex items-center gap-1 font-mono tabular-nums text-sm font-medium ${
                isPositive
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="h-4 w-4" />
              ) : (
                <ArrowDownRight className="h-4 w-4" />
              )}
              {formatPercent(periodDelta)}
              <span className="ml-1 font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
                {hoverLabel || (days === 1 ? 'últimas 24 h' : `últimos ${TIMEFRAMES.find((t) => t.days === days)?.label}`)}
              </span>
            </span>
          </div>
        </div>

        {/* Timeframe segmented buttons */}
        <div
          className="inline-flex items-center gap-1 self-start rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
          role="group"
          aria-label="Periodo del gráfico"
        >
          {TIMEFRAMES.map((tf) => {
            const active = days === tf.days;
            return (
              <button
                key={tf.days}
                type="button"
                onClick={() => setDays(tf.days)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chart viewport */}
      <div className="mt-6 h-[270px] sm:h-[300px] w-full">
        {loading ? (
          <div className="h-full w-full rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{top: 8, right: 6, left: 0, bottom: 0}}
              onMouseMove={(state) => {
                const idx = state?.activeTooltipIndex;
                if (typeof idx === 'number' && chartData[idx]) {
                  setHoverPrice(chartData[idx].price);
                  setHoverLabel(chartData[idx].label);
                }
              }}
              onMouseLeave={() => {
                setHoverPrice(null);
                setHoverLabel(null);
              }}
            >
              <defs>
                <linearGradient id={`priceGrad-${asset.symbol}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={strokeColor} stopOpacity={darkMode ? 0.25 : 0.16} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                minTickGap={42}
                tick={{fontSize: 11, fill: darkMode ? '#94A3B8' : '#64748B', fontFamily: 'IBM Plex Mono'}}
              />
              <YAxis
                domain={['auto', 'auto']}
                axisLine={false}
                tickLine={false}
                orientation="right"
                width={76}
                tickFormatter={(val: number) =>
                  val >= 1000
                    ? `${(val / 1000).toFixed(1)}k`
                    : val >= 1
                      ? val.toFixed(2)
                      : val.toFixed(3)
                }
                tick={{fontSize: 11, fill: darkMode ? '#94A3B8' : '#64748B', fontFamily: 'IBM Plex Mono'}}
              />
              <Tooltip
                cursor={{stroke: darkMode ? '#475569' : '#CBD5E1', strokeDasharray: '4 4'}}
                content={({active, payload}) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as {label: string; price: number};
                  return (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-sm">
                      <p className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-white">
                        {formatFiat(point.price, currency)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{point.label}</p>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="price"
                stroke={strokeColor}
                strokeWidth={2}
                fill={`url(#priceGrad-${asset.symbol})`}
                activeDot={{r: 4, strokeWidth: 2, stroke: darkMode ? '#0F172A' : '#FFFFFF'}}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Market stats strip (clean unboxed hairline separators) */}
      <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-slate-200 dark:border-slate-800 pt-5">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Máximo 24 h</p>
          <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
            {formatFiat(asset.high24hUsd * fx, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Mínimo 24 h</p>
          <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
            {formatFiat(asset.low24hUsd * fx, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Volumen 24 h</p>
          <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
            {formatCompactFiat(asset.volume24hUsd * fx, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Capitalización</p>
          <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
            {formatCompactFiat(asset.marketCapUsd * fx, currency)}
          </p>
        </div>
      </div>
    </section>
  );
}
