import type {AssetSymbol, P2pAssetSymbol, WalletNetwork} from '../types';

export interface NetworkConfig {
  id: WalletNetwork;
  label: string;
  shortLabel: string;
  nativeSymbol: P2pAssetSymbol;
  chainIdHex?: string;
  chainIdDec?: number;
  rpcUrls?: string[];
  explorerAddressUrl: string;
  explorerTxUrl: string;
  addressRegex: RegExp;
  txHashRegex: RegExp;
  placeholder: string;
  supportsDirectSign: boolean;
  supportedP2pAssets: P2pAssetSymbol[];
  stablecoinContract?: {
    symbol: 'USDC' | 'USDT';
    address: string;
    decimals: number;
  };
}

export const NETWORK_REGISTRY: Record<WalletNetwork, NetworkConfig> = {
  ethereum: {
    id: 'ethereum',
    label: 'Ethereum',
    shortLabel: 'ETH',
    nativeSymbol: 'ETH',
    chainIdHex: '0x1',
    chainIdDec: 1,
    rpcUrls: ['https://ethereum-rpc.publicnode.com'],
    explorerAddressUrl: 'https://etherscan.io/address/',
    explorerTxUrl: 'https://etherscan.io/tx/',
    addressRegex: /^0x[a-fA-F0-9]{40}$/,
    txHashRegex: /^0x[a-fA-F0-9]{64}$/,
    placeholder: '0x71C...3a9F',
    supportsDirectSign: true,
    supportedP2pAssets: ['ETH', 'USDC'],
    stablecoinContract: {
      symbol: 'USDC',
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      decimals: 6,
    },
  },
  bsc: {
    id: 'bsc',
    label: 'BNB Smart Chain',
    shortLabel: 'BSC',
    nativeSymbol: 'BNB',
    chainIdHex: '0x38',
    chainIdDec: 56,
    rpcUrls: ['https://bsc-rpc.publicnode.com'],
    explorerAddressUrl: 'https://bscscan.com/address/',
    explorerTxUrl: 'https://bscscan.com/tx/',
    addressRegex: /^0x[a-fA-F0-9]{40}$/,
    txHashRegex: /^0x[a-fA-F0-9]{64}$/,
    placeholder: '0x71C...3a9F',
    supportsDirectSign: true,
    supportedP2pAssets: ['BNB', 'USDC'],
    stablecoinContract: {
      symbol: 'USDC',
      address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
      decimals: 18,
    },
  },
  polygon: {
    id: 'polygon',
    label: 'Polygon',
    shortLabel: 'POL',
    nativeSymbol: 'POL',
    chainIdHex: '0x89',
    chainIdDec: 137,
    rpcUrls: ['https://polygon-bor-rpc.publicnode.com'],
    explorerAddressUrl: 'https://polygonscan.com/address/',
    explorerTxUrl: 'https://polygonscan.com/tx/',
    addressRegex: /^0x[a-fA-F0-9]{40}$/,
    txHashRegex: /^0x[a-fA-F0-9]{64}$/,
    placeholder: '0x71C...3a9F',
    supportsDirectSign: true,
    supportedP2pAssets: ['POL', 'USDC'],
    stablecoinContract: {
      symbol: 'USDC',
      address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
      decimals: 6,
    },
  },
  bitcoin: {
    id: 'bitcoin',
    label: 'Bitcoin',
    shortLabel: 'BTC',
    nativeSymbol: 'BTC',
    explorerAddressUrl: 'https://mempool.space/address/',
    explorerTxUrl: 'https://mempool.space/tx/',
    addressRegex: /^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/,
    txHashRegex: /^[a-fA-F0-9]{64}$/,
    placeholder: 'bc1q...',
    supportsDirectSign: false,
    supportedP2pAssets: ['BTC'],
  },
  solana: {
    id: 'solana',
    label: 'Solana',
    shortLabel: 'SOL',
    nativeSymbol: 'SOL',
    explorerAddressUrl: 'https://solscan.io/account/',
    explorerTxUrl: 'https://solscan.io/tx/',
    addressRegex: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
    txHashRegex: /^[1-9A-HJ-NP-Za-km-z]{64,100}$/,
    placeholder: '7xK...9mP',
    supportsDirectSign: false,
    supportedP2pAssets: ['SOL'],
  },
};

export const ALL_NETWORKS: WalletNetwork[] = ['ethereum', 'bsc', 'polygon', 'bitcoin', 'solana'];
export const ALL_P2P_ASSETS: P2pAssetSymbol[] = ['BTC', 'ETH', 'BNB', 'POL', 'SOL', 'USDC'];
export const ALL_MARKET_ASSETS: AssetSymbol[] = [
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

export const ADMIN_EMAIL = 'fireboxx510@gmail.com';
export const DEFAULT_FEE_BPS = 25; // 0.25%
export const DEFAULT_FEATURED_FEE_USD = 5;
export const WALLETCONNECT_PROJECT_ID =
  typeof import.meta !== 'undefined' ? String(import.meta.env?.VITE_WALLETCONNECT_PROJECT_ID || '') : '';
