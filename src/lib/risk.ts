import type {MarketPrice, P2pAssetSymbol} from '../types';

export interface RiskAssessment {
  suspicious: boolean;
  deviationPct: number;
  reason?: string;
}

export function evaluateOfferRisk(params: {
  offerSymbol: P2pAssetSymbol;
  offerAmount: number;
  wantSymbol: P2pAssetSymbol;
  wantAmount: number;
  prices: MarketPrice[];
}): RiskAssessment {
  const offerPrice = params.prices.find((p) => p.symbol === params.offerSymbol)?.priceUsd ?? 0;
  const wantPrice = params.prices.find((p) => p.symbol === params.wantSymbol)?.priceUsd ?? 0;

  if (offerPrice <= 0 || wantPrice <= 0 || params.offerAmount <= 0 || params.wantAmount <= 0) {
    return {suspicious: false, deviationPct: 0};
  }

  const offerUsd = params.offerAmount * offerPrice;
  const wantUsd = params.wantAmount * wantPrice;
  const deviationPct = ((wantUsd - offerUsd) / offerUsd) * 100;

  if (Math.abs(deviationPct) >= 20) {
    const dir = deviationPct > 0 ? 'por encima' : 'por debajo';
    return {
      suspicious: true,
      deviationPct: Number(deviationPct.toFixed(1)),
      reason: `Tasa ${Math.abs(deviationPct).toFixed(1)}% ${dir} del precio de mercado`,
    };
  }

  return {suspicious: false, deviationPct: Number(deviationPct.toFixed(1))};
}

export function calculatePlatformFee(amount: number, feeBps: number): {
  feeAmount: number;
  netAmount: number;
  feePercentLabel: string;
} {
  const safeBps = Math.max(0, Math.min(500, feeBps));
  const feeAmount = (amount * safeBps) / 10_000;
  const netAmount = Math.max(0, amount - feeAmount);
  return {
    feeAmount,
    netAmount,
    feePercentLabel: `${(safeBps / 100).toFixed(2)}%`,
  };
}
