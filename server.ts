import express from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface AssetMeta {
  symbol: string;
  coingeckoId: string;
  binancePair: string;
  name: string;
  category: 'Capa 1' | 'Stablecoins' | 'DeFi';
  color: string;
  fallbackUsd: number;
  fallbackChange24h: number;
  fallbackVol24h: number;
  fallbackMcap: number;
}

const ASSETS: AssetMeta[] = [
  {
    symbol: 'BTC',
    coingeckoId: 'bitcoin',
    binancePair: 'BTCUSDT',
    name: 'Bitcoin',
    category: 'Capa 1',
    color: '#F7931A',
    fallbackUsd: 94250.0,
    fallbackChange24h: 2.14,
    fallbackVol24h: 38400000000,
    fallbackMcap: 1865000000000,
  },
  {
    symbol: 'ETH',
    coingeckoId: 'ethereum',
    binancePair: 'ETHUSDT',
    name: 'Ethereum',
    category: 'Capa 1',
    color: '#627EEA',
    fallbackUsd: 3340.5,
    fallbackChange24h: 1.62,
    fallbackVol24h: 19200000000,
    fallbackMcap: 402000000000,
  },
  {
    symbol: 'BNB',
    coingeckoId: 'binancecoin',
    binancePair: 'BNBUSDT',
    name: 'BNB',
    category: 'Capa 1',
    color: '#F3BA2F',
    fallbackUsd: 695.4,
    fallbackChange24h: 0.94,
    fallbackVol24h: 2150000000,
    fallbackMcap: 100200000000,
  },
  {
    symbol: 'SOL',
    coingeckoId: 'solana',
    binancePair: 'SOLUSDT',
    name: 'Solana',
    category: 'Capa 1',
    color: '#14B8A6',
    fallbackUsd: 194.2,
    fallbackChange24h: -0.84,
    fallbackVol24h: 4120000000,
    fallbackMcap: 93800000000,
  },
  {
    symbol: 'USDC',
    coingeckoId: 'usd-coin',
    binancePair: 'USDCUSDT',
    name: 'USD Coin',
    category: 'Stablecoins',
    color: '#2775CA',
    fallbackUsd: 1.0,
    fallbackChange24h: 0.01,
    fallbackVol24h: 6500000000,
    fallbackMcap: 43000000000,
  },
  {
    symbol: 'POL',
    coingeckoId: 'polygon-ecosystem-token',
    binancePair: 'POLUSDT',
    name: 'Polygon',
    category: 'Capa 1',
    color: '#8247E5',
    fallbackUsd: 0.51,
    fallbackChange24h: 1.15,
    fallbackVol24h: 310000000,
    fallbackMcap: 5100000000,
  },
  {
    symbol: 'XRP',
    coingeckoId: 'ripple',
    binancePair: 'XRPUSDT',
    name: 'XRP',
    category: 'Capa 1',
    color: '#334155',
    fallbackUsd: 2.18,
    fallbackChange24h: 3.45,
    fallbackVol24h: 5800000000,
    fallbackMcap: 124000000000,
  },
  {
    symbol: 'ADA',
    coingeckoId: 'cardano',
    binancePair: 'ADAUSDT',
    name: 'Cardano',
    category: 'Capa 1',
    color: '#0033AD',
    fallbackUsd: 0.89,
    fallbackChange24h: -1.22,
    fallbackVol24h: 890000000,
    fallbackMcap: 31200000000,
  },
  {
    symbol: 'LINK',
    coingeckoId: 'chainlink',
    binancePair: 'LINKUSDT',
    name: 'Chainlink',
    category: 'DeFi',
    color: '#375BD2',
    fallbackUsd: 21.85,
    fallbackChange24h: 4.18,
    fallbackVol24h: 720000000,
    fallbackMcap: 13800000000,
  },
  {
    symbol: 'DOT',
    coingeckoId: 'polkadot',
    binancePair: 'DOTUSDT',
    name: 'Polkadot',
    category: 'DeFi',
    color: '#E6007A',
    fallbackUsd: 6.94,
    fallbackChange24h: -0.46,
    fallbackVol24h: 340000000,
    fallbackMcap: 10500000000,
  },
];

interface MarketPrice {
  symbol: string;
  coingeckoId: string;
  name: string;
  category: 'Capa 1' | 'Stablecoins' | 'DeFi';
  color: string;
  priceUsd: number;
  priceEur: number;
  change24h: number;
  high24hUsd: number;
  low24hUsd: number;
  volume24hUsd: number;
  marketCapUsd: number;
  sparkline: number[];
}

interface CacheEntry<T> {
  timestamp: number;
  data: T;
  source: 'live' | 'binance' | 'cache';
}

const PRICE_CACHE_TTL_MS = 25_000;
const CHART_CACHE_TTL_MS = 60_000;

let priceCache: CacheEntry<MarketPrice[]> | null = null;
const chartCache = new Map<string, CacheEntry<{timestamp: number; price: number}[]>>();
let cachedEurRate = 0.92;

function buildSyntheticSparkline(basePrice: number, changePct: number, points = 24, seed = 1): number[] {
  const result: number[] = [];
  const startPrice = basePrice / (1 + changePct / 100);
  for (let i = 0; i < points; i++) {
    const progress = i / (points - 1);
    const wave =
      Math.sin((i + seed * 3) * 0.65) * 0.012 +
      Math.cos((i + seed * 1.7) * 1.35) * 0.006;
    const val = startPrice + (basePrice - startPrice) * progress + basePrice * wave * (1 - progress * 0.3);
    result.push(Number(Math.max(val, basePrice * 0.5).toFixed(basePrice < 10 ? 4 : 2)));
  }
  result[result.length - 1] = basePrice;
  return result;
}

function buildFallbackPrices(): MarketPrice[] {
  return ASSETS.map((asset, idx) => ({
    symbol: asset.symbol,
    coingeckoId: asset.coingeckoId,
    name: asset.name,
    category: asset.category,
    color: asset.color,
    priceUsd: asset.fallbackUsd,
    priceEur: Number((asset.fallbackUsd * cachedEurRate).toFixed(asset.fallbackUsd < 10 ? 4 : 2)),
    change24h: asset.fallbackChange24h,
    high24hUsd: Number((asset.fallbackUsd * 1.028).toFixed(asset.fallbackUsd < 10 ? 4 : 2)),
    low24hUsd: Number((asset.fallbackUsd * 0.974).toFixed(asset.fallbackUsd < 10 ? 4 : 2)),
    volume24hUsd: asset.fallbackVol24h,
    marketCapUsd: asset.fallbackMcap,
    sparkline: buildSyntheticSparkline(asset.fallbackUsd, asset.fallbackChange24h, 24, idx + 1),
  }));
}

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OrbisExchangeApp/1.0',
      },
    });
  } finally {
    clearTimeout(id);
  }
}

async function fetchPricesFromCoinGecko(): Promise<MarketPrice[]> {
  const ids = ASSETS.map((a) => a.coingeckoId).join(',');
  const [usdRes, eurRes] = await Promise.all([
    fetchWithTimeout(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&sparkline=true&price_change_percentage=24h`
    ),
    fetchWithTimeout(`https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=eur`),
  ]);

  if (!usdRes.ok) {
    throw new Error(`CoinGecko HTTP ${usdRes.status}`);
  }

  const usdData = (await usdRes.json()) as Array<{
    id: string;
    current_price: number;
    price_change_percentage_24h?: number;
    high_24h?: number;
    low_24h?: number;
    total_volume?: number;
    market_cap?: number;
    sparkline_in_7d?: {price: number[]};
  }>;

  if (eurRes.ok) {
    const eurJson = (await eurRes.json()) as {'usd-coin'?: {eur?: number}};
    const rate = eurJson['usd-coin']?.eur;
    if (typeof rate === 'number' && rate > 0.5 && rate < 1.5) {
      cachedEurRate = rate;
    }
  }

  const byId = new Map(usdData.map((row) => [row.id, row]));

  return ASSETS.map((asset, idx) => {
    const row = byId.get(asset.coingeckoId);
    const priceUsd = row?.current_price ?? asset.fallbackUsd;
    const change24h = Number((row?.price_change_percentage_24h ?? asset.fallbackChange24h).toFixed(2));
    const rawSpark = row?.sparkline_in_7d?.price ?? [];
    const sparkline =
      rawSpark.length >= 12
        ? rawSpark.filter((_, i) => i % Math.max(1, Math.floor(rawSpark.length / 28)) === 0).slice(-28)
        : buildSyntheticSparkline(priceUsd, change24h, 24, idx + 1);

    return {
      symbol: asset.symbol,
      coingeckoId: asset.coingeckoId,
      name: asset.name,
      category: asset.category,
      color: asset.color,
      priceUsd,
      priceEur: Number((priceUsd * cachedEurRate).toFixed(priceUsd < 10 ? 4 : 2)),
      change24h,
      high24hUsd: row?.high_24h ?? Number((priceUsd * 1.025).toFixed(priceUsd < 10 ? 4 : 2)),
      low24hUsd: row?.low_24h ?? Number((priceUsd * 0.975).toFixed(priceUsd < 10 ? 4 : 2)),
      volume24hUsd: row?.total_volume ?? asset.fallbackVol24h,
      marketCapUsd: row?.market_cap ?? asset.fallbackMcap,
      sparkline,
    };
  });
}

async function fetchPricesFromBinance(): Promise<MarketPrice[]> {
  const symbols = JSON.stringify(ASSETS.map((a) => a.binancePair));
  const res = await fetchWithTimeout(
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbols)}`
  );
  if (!res.ok) {
    throw new Error(`Binance HTTP ${res.status}`);
  }
  const rows = (await res.json()) as Array<{
    symbol: string;
    lastPrice: string;
    priceChangePercent: string;
    highPrice: string;
    lowPrice: string;
    quoteVolume: string;
  }>;
  const byPair = new Map(rows.map((r) => [r.symbol, r]));

  return ASSETS.map((asset, idx) => {
    const row = byPair.get(asset.binancePair);
    const priceUsd = row ? parseFloat(row.lastPrice) : asset.fallbackUsd;
    const change24h = row ? Number(parseFloat(row.priceChangePercent).toFixed(2)) : asset.fallbackChange24h;
    return {
      symbol: asset.symbol,
      coingeckoId: asset.coingeckoId,
      name: asset.name,
      category: asset.category,
      color: asset.color,
      priceUsd,
      priceEur: Number((priceUsd * cachedEurRate).toFixed(priceUsd < 10 ? 4 : 2)),
      change24h,
      high24hUsd: row ? parseFloat(row.highPrice) : Number((priceUsd * 1.025).toFixed(2)),
      low24hUsd: row ? parseFloat(row.lowPrice) : Number((priceUsd * 0.975).toFixed(2)),
      volume24hUsd: row ? parseFloat(row.quoteVolume) : asset.fallbackVol24h,
      marketCapUsd: asset.fallbackMcap,
      sparkline: buildSyntheticSparkline(priceUsd, change24h, 24, idx + 1),
    };
  });
}

async function getMarketPrices(): Promise<{
  prices: MarketPrice[];
  eurRate: number;
  updatedAt: string;
  source: 'live' | 'binance' | 'cache';
}> {
  const now = Date.now();
  if (priceCache && now - priceCache.timestamp < PRICE_CACHE_TTL_MS) {
    return {
      prices: priceCache.data,
      eurRate: cachedEurRate,
      updatedAt: new Date(priceCache.timestamp).toISOString(),
      source: priceCache.source,
    };
  }

  try {
    const data = await fetchPricesFromCoinGecko();
    priceCache = {timestamp: now, data, source: 'live'};
    return {prices: data, eurRate: cachedEurRate, updatedAt: new Date(now).toISOString(), source: 'live'};
  } catch {
    try {
      const data = await fetchPricesFromBinance();
      priceCache = {timestamp: now, data, source: 'binance'};
      return {prices: data, eurRate: cachedEurRate, updatedAt: new Date(now).toISOString(), source: 'binance'};
    } catch {
      const fallback = priceCache ? priceCache.data : buildFallbackPrices();
      return {
        prices: fallback,
        eurRate: cachedEurRate,
        updatedAt: new Date(priceCache?.timestamp ?? now).toISOString(),
        source: 'cache',
      };
    }
  }
}

function buildFallbackHistory(spotPrice: number, change24h: number, days: number) {
  const points = days <= 1 ? 48 : days <= 7 ? 56 : days <= 30 ? 60 : days <= 90 ? 64 : 72;
  const now = Date.now();
  const totalMs = days * 24 * 60 * 60 * 1000;
  const driftFactor = days <= 1 ? change24h / 100 : (change24h / 100) * Math.min(3.5, Math.sqrt(days));
  const startPrice = spotPrice / (1 + Math.max(-0.45, Math.min(0.65, driftFactor)));
  const volatility = spotPrice < 1.1 && spotPrice > 0.9 ? 0.0012 : Math.min(0.06, 0.012 + Math.sqrt(days) * 0.003);

  const series: {timestamp: number; price: number}[] = [];
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const ts = now - totalMs * (1 - t);
    const wave =
      Math.sin(i * 0.42 + days) * volatility * 0.65 +
      Math.cos(i * 1.13 + spotPrice) * volatility * 0.35 +
      Math.sin(i * 0.17) * volatility * 0.45;
    const price = i === points - 1
      ? spotPrice
      : Math.max(spotPrice * 0.4, startPrice + (spotPrice - startPrice) * t + spotPrice * wave * (1 - t * 0.25));
    series.push({
      timestamp: Math.round(ts),
      price: Number(price.toFixed(spotPrice < 10 ? 4 : 2)),
    });
  }
  return series;
}

const app = express();
app.use(express.json({limit: '1mb'}));

app.get('/api/prices', async (_req, res) => {
  try {
    const payload = await getMarketPrices();
    res.json(payload);
  } catch {
    res.status(500).json({error: 'No se pudieron obtener las cotizaciones.'});
  }
});

app.get('/api/chart/:coinId', async (req, res) => {
  const coinId = String(req.params.coinId || '').toLowerCase();
  const asset = ASSETS.find((a) => a.coingeckoId === coinId || a.symbol.toLowerCase() === coinId);
  if (!asset) {
    res.status(404).json({error: 'Activo no soportado.'});
    return;
  }

  const allowedDays = [1, 7, 30, 90, 365];
  const rawDays = Number(req.query.days || 7);
  const days = allowedDays.includes(rawDays) ? rawDays : 7;
  const cacheKey = `${asset.coingeckoId}:${days}`;
  const now = Date.now();
  const cached = chartCache.get(cacheKey);
  if (cached && now - cached.timestamp < CHART_CACHE_TTL_MS) {
    res.json({coinId: asset.coingeckoId, symbol: asset.symbol, days, points: cached.data, source: cached.source});
    return;
  }

  try {
    const cgRes = await fetchWithTimeout(
      `https://api.coingecko.com/api/v3/coins/${asset.coingeckoId}/market_chart?vs_currency=usd&days=${days}`
    );
    if (!cgRes.ok) {
      throw new Error(`CoinGecko chart HTTP ${cgRes.status}`);
    }
    const json = (await cgRes.json()) as {prices?: [number, number][]};
    const raw = json.prices ?? [];
    if (raw.length < 2) {
      throw new Error('Empty chart series');
    }
    const step = Math.max(1, Math.floor(raw.length / 72));
    const points = raw
      .filter((_, idx) => idx % step === 0 || idx === raw.length - 1)
      .map(([ts, price]) => ({
        timestamp: ts,
        price: Number(price.toFixed(price < 10 ? 4 : 2)),
      }));
    chartCache.set(cacheKey, {timestamp: now, data: points, source: 'live'});
    res.json({coinId: asset.coingeckoId, symbol: asset.symbol, days, points, source: 'live'});
  } catch {
    const {prices} = await getMarketPrices();
    const current = prices.find((p) => p.symbol === asset.symbol);
    const points = buildFallbackHistory(
      current?.priceUsd ?? asset.fallbackUsd,
      current?.change24h ?? asset.fallbackChange24h,
      days
    );
    chartCache.set(cacheKey, {timestamp: now, data: points, source: 'cache'});
    res.json({coinId: asset.coingeckoId, symbol: asset.symbol, days, points, source: 'cache'});
  }
});

app.get('/api/orderbook/:symbol', async (req, res) => {
  const sym = String(req.params.symbol || '').toUpperCase();
  const asset = ASSETS.find((a) => a.symbol === sym);
  if (!asset) {
    res.status(404).json({error: 'Par no encontrado.'});
    return;
  }
  const {prices} = await getMarketPrices();
  const spot = prices.find((p) => p.symbol === sym)?.priceUsd ?? asset.fallbackUsd;
  const spreadFactor = sym === 'USDC' ? 0.0002 : 0.0008;
  const decimals = spot < 10 ? 4 : 2;

  const asks = Array.from({length: 6}, (_, i) => {
    const price = Number((spot * (1 + spreadFactor * (i + 1))).toFixed(decimals));
    const amount = Number((((sym === 'BTC' ? 0.42 : sym === 'ETH' ? 5.2 : 120) * (1 + (i % 3) * 0.65)) * (0.7 + ((i * 7) % 5) * 0.22)).toFixed(sym === 'BTC' ? 4 : sym === 'ETH' ? 3 : 2));
    return {price, amount, totalUsd: Number((price * amount).toFixed(2))};
  }).reverse();

  const bids = Array.from({length: 6}, (_, i) => {
    const price = Number((spot * (1 - spreadFactor * (i + 1))).toFixed(decimals));
    const amount = Number((((sym === 'BTC' ? 0.48 : sym === 'ETH' ? 5.8 : 135) * (1 + ((i + 1) % 3) * 0.55)) * (0.65 + ((i * 5) % 4) * 0.28)).toFixed(sym === 'BTC' ? 4 : sym === 'ETH' ? 3 : 2));
    return {price, amount, totalUsd: Number((price * amount).toFixed(2))};
  });

  res.json({symbol: sym, spotPriceUsd: spot, asks, bids});
});

const WALLET_CACHE_TTL_MS = 20_000;
const walletBalanceCache = new Map<
  string,
  {timestamp: number; payload: {network: string; address: string; balances: {symbol: string; amount: number}[]; source: string}}
>();

const ETH_ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const BTC_ADDR_RE = /^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/;
const SOL_ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_NETWORK_CONFIG: Record<
  'ethereum' | 'bsc' | 'polygon',
  {rpcs: string[]; nativeSymbol: string; usdcContract: string; usdcDecimals: number}
> = {
  ethereum: {
    rpcs: ['https://ethereum-rpc.publicnode.com', 'https://cloudflare-eth.com'],
    nativeSymbol: 'ETH',
    usdcContract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    usdcDecimals: 6,
  },
  bsc: {
    rpcs: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.binance.org'],
    nativeSymbol: 'BNB',
    usdcContract: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
    usdcDecimals: 18,
  },
  polygon: {
    rpcs: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon-rpc.com'],
    nativeSymbol: 'POL',
    usdcContract: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
    usdcDecimals: 6,
  },
};

const EVM_TX_RE = /^0x[a-fA-F0-9]{64}$/;
const BTC_TX_RE = /^[a-fA-F0-9]{64}$/;
const SOL_TX_RE = /^[1-9A-HJ-NP-Za-km-z]{64,100}$/;

async function fetchEvmBalances(
  network: 'ethereum' | 'bsc' | 'polygon',
  address: string
): Promise<{symbol: string; amount: number}[]> {
  const cfg = EVM_NETWORK_CONFIG[network];
  const padded = address.slice(2).toLowerCase().padStart(64, '0');
  const usdcDataCall = `0x70a08231${padded}`;

  let lastErr: unknown = null;
  for (const rpcUrl of cfg.rpcs) {
    try {
      const [nativeRes, usdcRes] = await Promise.all([
        fetch(rpcUrl, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'eth_getBalance',
            params: [address, 'latest'],
          }),
          signal: AbortSignal.timeout(6000),
        }),
        fetch(rpcUrl, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 2,
            method: 'eth_call',
            params: [{to: cfg.usdcContract, data: usdcDataCall}, 'latest'],
          }),
          signal: AbortSignal.timeout(6000),
        }),
      ]);

      if (!nativeRes.ok) throw new Error(`RPC HTTP ${nativeRes.status}`);
      const nativeJson = (await nativeRes.json()) as {result?: string};
      if (typeof nativeJson.result !== 'string' || !nativeJson.result.startsWith('0x')) {
        throw new Error('Invalid balance response');
      }
      const nativeAmount = Number(BigInt(nativeJson.result)) / 1e18;

      let usdcAmount = 0;
      if (usdcRes.ok) {
        const usdcJson = (await usdcRes.json()) as {result?: string};
        if (typeof usdcJson.result === 'string' && usdcJson.result.startsWith('0x') && usdcJson.result.length > 2) {
          usdcAmount = Number(BigInt(usdcJson.result)) / Math.pow(10, cfg.usdcDecimals);
        }
      }

      return [
        {symbol: cfg.nativeSymbol, amount: Number(nativeAmount.toFixed(8))},
        {symbol: 'USDC', amount: Number(usdcAmount.toFixed(4))},
      ];
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error(`No se pudo consultar la red ${network}.`);
}

async function fetchBitcoinBalances(address: string): Promise<{symbol: string; amount: number}[]> {
  const res = await fetchWithTimeout(`https://mempool.space/api/address/${encodeURIComponent(address)}`, 6000);
  if (!res.ok) throw new Error(`Bitcoin API HTTP ${res.status}`);
  const data = (await res.json()) as {
    chain_stats?: {funded_txo_sum?: number; spent_txo_sum?: number};
    mempool_stats?: {funded_txo_sum?: number; spent_txo_sum?: number};
  };
  const confirmed = (data.chain_stats?.funded_txo_sum ?? 0) - (data.chain_stats?.spent_txo_sum ?? 0);
  const unconfirmed = (data.mempool_stats?.funded_txo_sum ?? 0) - (data.mempool_stats?.spent_txo_sum ?? 0);
  const btc = Math.max(0, confirmed + unconfirmed) / 1e8;
  return [{symbol: 'BTC', amount: Number(btc.toFixed(8))}];
}

async function fetchSolanaBalances(address: string): Promise<{symbol: string; amount: number}[]> {
  const res = await fetch('https://api.mainnet-beta.solana.com', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getBalance',
      params: [address],
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
  const data = (await res.json()) as {result?: {value?: number}};
  const lamports = Number(data.result?.value ?? 0);
  return [{symbol: 'SOL', amount: Number((Math.max(0, lamports) / 1e9).toFixed(6))}];
}

app.get('/api/wallet-balance', async (req, res) => {
  const network = String(req.query.network || '').toLowerCase();
  const address = String(req.query.address || '').trim();

  if (network === 'ethereum' || network === 'bsc' || network === 'polygon') {
    if (!ETH_ADDR_RE.test(address)) {
      res.status(400).json({error: 'Dirección EVM inválida (debe iniciar con 0x y tener 42 caracteres).'});
      return;
    }
  } else if (network === 'bitcoin') {
    if (!BTC_ADDR_RE.test(address)) {
      res.status(400).json({error: 'Dirección de Bitcoin inválida (bc1..., 1... o 3...).'});
      return;
    }
  } else if (network === 'solana') {
    if (!SOL_ADDR_RE.test(address)) {
      res.status(400).json({error: 'Dirección de Solana inválida.'});
      return;
    }
  } else {
    res.status(400).json({error: 'Red no soportada. Usa ethereum, bsc, polygon, bitcoin o solana.'});
    return;
  }

  const cacheKey = `${network}:${address.toLowerCase()}`;
  const now = Date.now();
  const cached = walletBalanceCache.get(cacheKey);
  if (cached && now - cached.timestamp < WALLET_CACHE_TTL_MS) {
    res.json(cached.payload);
    return;
  }

  try {
    let balances: {symbol: string; amount: number}[];
    if (network === 'ethereum' || network === 'bsc' || network === 'polygon') {
      balances = await fetchEvmBalances(network, address);
    } else if (network === 'bitcoin') {
      balances = await fetchBitcoinBalances(address);
    } else {
      balances = await fetchSolanaBalances(address);
    }
    const payload = {network, address, balances, source: 'onchain'};
    walletBalanceCache.set(cacheKey, {timestamp: now, payload});
    res.json(payload);
  } catch {
    res.status(502).json({
      error: 'No se pudo consultar el saldo en la red en este momento. Intenta de nuevo en unos segundos.',
    });
  }
});

app.post('/api/verify-tx', async (req, res) => {
  const network = String(req.body?.network || '').toLowerCase();
  const txHash = String(req.body?.txHash || '').trim();
  const expectedTo = String(req.body?.expectedTo || '').trim();

  if (network === 'ethereum' || network === 'bsc' || network === 'polygon') {
    if (!EVM_TX_RE.test(txHash)) {
      res.status(400).json({verified: false, network, txHash, message: 'Formato de hash EVM inválido (0x + 64 hex).'});
      return;
    }
    const cfg = EVM_NETWORK_CONFIG[network];
    for (const rpcUrl of cfg.rpcs) {
      try {
        const [txRes, receiptRes] = await Promise.all([
          fetch(rpcUrl, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'eth_getTransactionByHash', params: [txHash]}),
            signal: AbortSignal.timeout(6000),
          }),
          fetch(rpcUrl, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({jsonrpc: '2.0', id: 2, method: 'eth_getTransactionReceipt', params: [txHash]}),
            signal: AbortSignal.timeout(6000),
          }),
        ]);
        const txJson = (await txRes.json()) as {result?: {from?: string; to?: string; value?: string} | null};
        const rcJson = (await receiptRes.json()) as {result?: {status?: string} | null};
        const tx = txJson.result;
        const rc = rcJson.result;
        if (!tx) {
          res.json({verified: false, network, txHash, message: 'Transacción no encontrada aún en esta red.'});
          return;
        }
        const ok = rc?.status === '0x1';
        const amount = tx.value ? Number(BigInt(tx.value)) / 1e18 : 0;
        const recipientMatches =
          !expectedTo ||
          (tx.to && tx.to.toLowerCase() === expectedTo.toLowerCase()) ||
          (tx.to && tx.to.toLowerCase() === cfg.usdcContract.toLowerCase());

        if (!ok) {
          res.json({verified: false, network, txHash, from: tx.from, to: tx.to, message: 'La transacción está pendiente o falló en cadena.'});
          return;
        }
        if (!recipientMatches) {
          res.json({verified: false, network, txHash, from: tx.from, to: tx.to, message: 'El destinatario de la transacción no coincide con la billetera de la oferta.'});
          return;
        }
        res.json({
          verified: true,
          network,
          txHash,
          from: tx.from,
          to: tx.to,
          amount: Number(amount.toFixed(6)),
          confirmations: 1,
          message: 'Transacción confirmada y verificada en cadena.',
        });
        return;
      } catch {
        // try next RPC
      }
    }
    res.status(502).json({verified: false, network, txHash, message: 'No se pudo conectar al nodo público para verificar.'});
    return;
  }

  if (network === 'bitcoin') {
    if (!BTC_TX_RE.test(txHash)) {
      res.status(400).json({verified: false, network, txHash, message: 'Hash de transacción Bitcoin inválido (64 caracteres hex).'});
      return;
    }
    try {
      const btcRes = await fetchWithTimeout(`https://mempool.space/api/tx/${encodeURIComponent(txHash)}`, 6000);
      if (!btcRes.ok) {
        res.json({verified: false, network, txHash, message: 'Transacción Bitcoin no encontrada.'});
        return;
      }
      const data = (await btcRes.json()) as {
        status?: {confirmed?: boolean};
        vout?: {scriptpubkey_address?: string; value?: number}[];
      };
      const confirmed = Boolean(data.status?.confirmed);
      const matchedOut = expectedTo
        ? data.vout?.find((o) => o.scriptpubkey_address === expectedTo)
        : data.vout?.[0];
      if (!matchedOut) {
        res.json({verified: false, network, txHash, message: 'La salida Bitcoin no coincide con la dirección de destino.'});
        return;
      }
      res.json({
        verified: confirmed,
        network,
        txHash,
        to: matchedOut.scriptpubkey_address,
        amount: Number(((matchedOut.value ?? 0) / 1e8).toFixed(8)),
        confirmations: confirmed ? 1 : 0,
        message: confirmed
          ? 'Transacción Bitcoin confirmada en bloque.'
          : 'Transacción detectada en mempool; aún espera confirmación.',
      });
    } catch {
      res.status(502).json({verified: false, network, txHash, message: 'Error consultando mempool.space.'});
    }
    return;
  }

  if (network === 'solana') {
    if (!SOL_TX_RE.test(txHash)) {
      res.status(400).json({verified: false, network, txHash, message: 'Firma de transacción Solana inválida.'});
      return;
    }
    try {
      const solRes = await fetch('https://api.mainnet-beta.solana.com', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getSignatureStatuses',
          params: [[txHash], {searchTransactionHistory: true}],
        }),
        signal: AbortSignal.timeout(6000),
      });
      const json = (await solRes.json()) as {
        result?: {value?: ({confirmationStatus?: string; err?: unknown} | null)[]};
      };
      const status = json.result?.value?.[0];
      if (!status) {
        res.json({verified: false, network, txHash, message: 'Transacción Solana no encontrada.'});
        return;
      }
      const ok = !status.err && (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized');
      res.json({
        verified: ok,
        network,
        txHash,
        confirmations: ok ? 1 : 0,
        message: ok
          ? `Transacción Solana verificada (${status.confirmationStatus}).`
          : 'Transacción Solana fallida o pendiente de finalización.',
      });
    } catch {
      res.status(502).json({verified: false, network, txHash, message: 'Error consultando nodo público de Solana.'});
    }
    return;
  }

  res.status(400).json({verified: false, network, txHash, message: 'Red no soportada para verificación.'});
});

async function startServer() {
  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Orbis server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Orbis server:', err);
  process.exit(1);
});
