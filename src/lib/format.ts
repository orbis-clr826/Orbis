import type {AssetSymbol, FiatCurrency} from '../types';

export function formatFiat(amount: number, currency: FiatCurrency = 'USD', maxDecimals?: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const decimals =
    maxDecimals !== undefined ? maxDecimals : Math.abs(safe) < 2 && safe !== 0 ? 4 : 2;
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency,
    minimumFractionDigits: Math.min(2, decimals),
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatCompactFiat(amount: number, currency: FiatCurrency = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const symbol = currency === 'EUR' ? '€' : '$';
  if (safe >= 1_000_000_000_000) {
    return `${symbol}${(safe / 1_000_000_000_000).toFixed(2)} B`;
  }
  if (safe >= 1_000_000_000) {
    return `${symbol}${(safe / 1_000_000_000).toFixed(2)} mil M`;
  }
  if (safe >= 1_000_000) {
    return `${symbol}${(safe / 1_000_000).toFixed(1)} M`;
  }
  return formatFiat(safe, currency, 0);
}

export function formatCrypto(amount: number, symbol?: AssetSymbol | 'VIRTUAL'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe === 0) return '0';
  let maxDecimals = 4;
  if (symbol === 'BTC' || symbol === 'ETH') maxDecimals = 6;
  else if (symbol === 'USDC' || symbol === 'VIRTUAL') maxDecimals = 2;
  else if (safe < 0.01) maxDecimals = 6;
  else if (safe >= 1000) maxDecimals = 2;

  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(safe);
}

export function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${safe.toFixed(2)}%`;
}

export function formatRate(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '0';
  if (rate >= 1000) return rate.toLocaleString('es-ES', {maximumFractionDigits: 2});
  if (rate >= 1) return rate.toLocaleString('es-ES', {maximumFractionDigits: 4});
  return rate.toLocaleString('es-ES', {maximumFractionDigits: 6});
}

export function formatTimestamp(ts?: {seconds: number} | null): string {
  if (!ts || typeof ts.seconds !== 'number') return 'Ahora mismo';
  const date = new Date(ts.seconds * 1000);
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function roundAmount(value: number, decimals = 8): number {
  const factor = Math.pow(10, decimals);
  return Math.round((Number.isFinite(value) ? value : 0) * factor) / factor;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([`\uFEFF${csv}`], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
