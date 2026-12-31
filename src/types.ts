export type AssetSymbol =
  | 'BTC'
  | 'ETH'
  | 'BNB'
  | 'SOL'
  | 'USDC'
  | 'POL'
  | 'XRP'
  | 'ADA'
  | 'LINK'
  | 'DOT';

export type FiatCurrency = 'USD' | 'EUR';
export type AssetCategory = 'Capa 1' | 'Stablecoins' | 'DeFi';
export type ActiveTab =
  | 'intercambiar'
  | 'p2p'
  | 'mercados'
  | 'billeteras'
  | 'panel'
  | 'admin';

export type WalletNetwork = 'ethereum' | 'bsc' | 'polygon' | 'bitcoin' | 'solana';
export type P2pAssetSymbol = 'BTC' | 'ETH' | 'BNB' | 'POL' | 'SOL' | 'USDC';

export const SUPPORTED_SYMBOLS: AssetSymbol[] = [
  'BTC',
  'ETH',
  'BNB',
  'SOL',
  'USDC',
  'POL',
  'XRP',
  'ADA',
  'LINK',
  'DOT',
];

export const TRADING_FEE_RATE = 0.001; // 0.10% virtual desk reference fee

export interface MarketPrice {
  symbol: AssetSymbol;
  coingeckoId: string;
  name: string;
  category: AssetCategory;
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

export interface PricesResponse {
  prices: MarketPrice[];
  eurRate: number;
  updatedAt: string;
  source: 'live' | 'binance' | 'cache';
}

export interface ChartPoint {
  timestamp: number;
  price: number;
}

export interface OrderBookRow {
  price: number;
  amount: number;
  totalUsd: number;
}

export interface OrderBookData {
  symbol: AssetSymbol;
  spotPriceUsd: number;
  asks: OrderBookRow[];
  bids: OrderBookRow[];
}

export interface FirestoreTimestamp {
  seconds: number;
  nanoseconds: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  country?: string;
  bio?: string;
  preferredCurrency: FiatCurrency;
  walletInitialized: boolean;
  isSuspended?: boolean;
  blockedUserIds?: string[];
  createdAt?: FirestoreTimestamp | null;
  updatedAt?: FirestoreTimestamp | null;
}

export interface PublicProfileDoc {
  uid: string;
  displayName: string;
  country?: string;
  bio?: string;
  ratingSum: number;
  ratingCount: number;
  completedTrades: number;
  isSuspended: boolean;
  createdAt?: FirestoreTimestamp | null;
  updatedAt?: FirestoreTimestamp | null;
}

export interface BalanceDoc {
  symbol: AssetSymbol;
  ownerId: string;
  amount: number;
  updatedAt?: FirestoreTimestamp | null;
}

export type TransactionType = 'swap' | 'deposit' | 'limit_fill' | 'limit_cancel';

export interface TransactionDoc {
  txId: string;
  ownerId: string;
  type: TransactionType;
  fromSymbol: AssetSymbol | 'VIRTUAL';
  fromAmount: number;
  toSymbol: AssetSymbol;
  toAmount: number;
  rate: number;
  feeUsd: number;
  createdAt?: FirestoreTimestamp | null;
}

export type LimitOrderStatus = 'open' | 'filled' | 'cancelled';

export interface LimitOrderDoc {
  orderId: string;
  ownerId: string;
  fromSymbol: AssetSymbol;
  fromAmount: number;
  toSymbol: AssetSymbol;
  targetRate: number;
  estimatedToAmount: number;
  status: LimitOrderStatus;
  createdAt?: FirestoreTimestamp | null;
  updatedAt?: FirestoreTimestamp | null;
}

export interface OnChainBalance {
  symbol: string;
  amount: number;
}

export interface ConnectedWalletDoc {
  walletId: string;
  ownerId: string;
  network: WalletNetwork;
  address: string;
  label: string;
  providerName: string;
  connectionType: 'injected' | 'manual';
  createdAt?: FirestoreTimestamp | null;
  updatedAt?: FirestoreTimestamp | null;
}

export type P2pOfferStatus =
  | 'open'
  | 'escrow_pending'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export interface P2pOfferDoc {
  offerId: string;
  creatorId: string;
  creatorLabel: string;
  offerSymbol: P2pAssetSymbol;
  offerAmount: number;
  offerNetwork: WalletNetwork;
  creatorWallet: string;
  wantSymbol: P2pAssetSymbol;
  wantAmount: number;
  wantNetwork: WalletNetwork;
  creatorReceiveWallet: string;
  exchangeRate: number;
  terms: string;
  feeBps: number;
  isFeatured: boolean;
  suspiciousFlag: boolean;
  suspiciousReason?: string;
  status: P2pOfferStatus;
  counterpartyId?: string;
  counterpartyLabel?: string;
  counterpartyWallet?: string;
  counterpartyReceiveWallet?: string;
  creatorTxHash?: string;
  counterpartyTxHash?: string;
  creatorTxVerified?: boolean;
  counterpartyTxVerified?: boolean;
  createdAt?: FirestoreTimestamp | null;
  updatedAt?: FirestoreTimestamp | null;
}

export type ProposalStatus = 'open' | 'accepted' | 'rejected';

export interface ProposalDoc {
  proposalId: string;
  offerId: string;
  proposerId: string;
  proposerLabel: string;
  proposerWallet: string;
  proposerReceiveWallet: string;
  proposedWantAmount: number;
  message: string;
  status: ProposalStatus;
  createdAt?: FirestoreTimestamp | null;
  updatedAt?: FirestoreTimestamp | null;
}

export interface ReviewDoc {
  reviewId: string;
  targetUserId: string;
  authorId: string;
  authorLabel: string;
  offerId: string;
  rating: number;
  comment: string;
  createdAt?: FirestoreTimestamp | null;
}

export type ReportTargetType = 'offer' | 'user';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';

export interface ReportDoc {
  reportId: string;
  reporterId: string;
  reporterLabel: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details: string;
  status: ReportStatus;
  adminNote?: string;
  createdAt?: FirestoreTimestamp | null;
  updatedAt?: FirestoreTimestamp | null;
}

export interface PlatformConfigDoc {
  feeBps: number;
  featuredFeeUsd: number;
  enabledNetworks: WalletNetwork[];
  enabledAssets: P2pAssetSymbol[];
  updatedAt?: FirestoreTimestamp | null;
}

export interface VerifyTxResponse {
  verified: boolean;
  network: WalletNetwork;
  txHash: string;
  from?: string;
  to?: string;
  amount?: number;
  confirmations?: number;
  message: string;
}
