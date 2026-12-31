import {deleteDoc, doc, serverTimestamp, setDoc} from 'firebase/firestore';
import {db, handleFirestoreError, OperationType} from './firebase';
import {NETWORK_REGISTRY} from '../config/networks';
import type {
  ConnectedWalletDoc,
  OnChainBalance,
  P2pAssetSymbol,
  VerifyTxResponse,
  WalletNetwork,
} from '../types';

export const NETWORK_META = NETWORK_REGISTRY;

export function validateAddress(network: WalletNetwork, address: string): boolean {
  const cfg = NETWORK_REGISTRY[network];
  if (!cfg) return false;
  return cfg.addressRegex.test(address.trim());
}

export function detectNetworkFromAddress(address: string): WalletNetwork | null {
  const clean = address.trim();
  if (NETWORK_REGISTRY.ethereum.addressRegex.test(clean)) return 'ethereum';
  if (NETWORK_REGISTRY.bitcoin.addressRegex.test(clean)) return 'bitcoin';
  if (NETWORK_REGISTRY.solana.addressRegex.test(clean)) return 'solana';
  return null;
}

export function shortenAddress(address: string, head = 6, tail = 4): string {
  if (!address || address.length <= head + tail + 3) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function getExplorerUrl(network: WalletNetwork, address: string): string {
  if (!validateAddress(network, address)) return '#';
  return `${NETWORK_REGISTRY[network].explorerAddressUrl}${encodeURIComponent(address.trim())}`;
}

export function getExplorerTxUrl(network: WalletNetwork, txHash: string): string {
  const clean = txHash.trim();
  if (!NETWORK_REGISTRY[network].txHashRegex.test(clean)) return '#';
  return `${NETWORK_REGISTRY[network].explorerTxUrl}${encodeURIComponent(clean)}`;
}

export function defaultNetworkForSymbol(symbol: P2pAssetSymbol): WalletNetwork {
  if (symbol === 'BTC') return 'bitcoin';
  if (symbol === 'SOL') return 'solana';
  if (symbol === 'BNB') return 'bsc';
  if (symbol === 'POL') return 'polygon';
  return 'ethereum';
}

export async function fetchWalletBalances(
  network: WalletNetwork,
  address: string
): Promise<OnChainBalance[]> {
  const res = await fetch(
    `/api/wallet-balance?network=${encodeURIComponent(network)}&address=${encodeURIComponent(address.trim())}`
  );
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as {error?: string};
    throw new Error(errJson.error || 'No se pudo consultar el saldo en la red.');
  }
  const data = (await res.json()) as {balances?: OnChainBalance[]};
  return Array.isArray(data.balances) ? data.balances : [];
}

export async function verifyOnChainTransaction(params: {
  network: WalletNetwork;
  txHash: string;
  expectedTo: string;
}): Promise<VerifyTxResponse> {
  const res = await fetch('/api/verify-tx', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<VerifyTxResponse>;
  return {
    verified: Boolean(data.verified),
    network: params.network,
    txHash: params.txHash.trim(),
    from: data.from,
    to: data.to,
    amount: data.amount,
    confirmations: data.confirmations,
    message: data.message || 'No se pudo verificar la transacción.',
  };
}

interface Eip1193Provider {
  request: (args: {method: string; params?: unknown[]}) => Promise<unknown>;
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isRabby?: boolean;
  isBraveWallet?: boolean;
  isTrust?: boolean;
  isBinance?: boolean;
}

interface SolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  connect: () => Promise<{publicKey: {toString: () => string}}>;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
    BinanceChain?: Eip1193Provider;
    solana?: SolanaProvider;
    phantom?: {solana?: SolanaProvider};
    solflare?: SolanaProvider;
  }
}

export interface DetectedWallet {
  id: string;
  name: string;
  network: WalletNetwork;
  icon?: string;
  provider?: Eip1193Provider;
  solanaProvider?: SolanaProvider;
}

interface Eip6963AnnounceEvent extends Event {
  detail?: {
    info?: {uuid?: string; name?: string; icon?: string; rdns?: string};
    provider?: Eip1193Provider;
  };
}

export function discoverInjectedWallets(): Promise<DetectedWallet[]> {
  return new Promise((resolve) => {
    const found: DetectedWallet[] = [];
    const seenNames = new Set<string>();

    const onAnnounce = (event: Event) => {
      const ev = event as Eip6963AnnounceEvent;
      const name = ev.detail?.info?.name?.trim();
      const provider = ev.detail?.provider;
      const icon = ev.detail?.info?.icon;
      if (name && provider && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        found.push({
          id: ev.detail?.info?.uuid || name.toLowerCase().replace(/\s+/g, '-'),
          name,
          network: 'ethereum',
          icon: icon && icon.startsWith('data:image/') ? icon : undefined,
          provider,
        });
      }
    };

    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));

    window.setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);

      if (window.ethereum && found.length === 0) {
        const eth = window.ethereum;
        const label = eth.isRabby
          ? 'Rabby Wallet'
          : eth.isCoinbaseWallet
            ? 'Coinbase Wallet'
            : eth.isBraveWallet
              ? 'Brave Wallet'
              : eth.isTrust
                ? 'Trust Wallet'
                : eth.isBinance
                  ? 'Binance Web3 Wallet'
                  : eth.isMetaMask
                    ? 'MetaMask'
                    : 'Billetera EVM';
        found.push({
          id: 'window-ethereum',
          name: label,
          network: 'ethereum',
          provider: eth,
        });
      }

      if (window.BinanceChain && !seenNames.has('binance web3 wallet')) {
        found.push({
          id: 'binance-chain',
          name: 'Binance Web3 Wallet',
          network: 'bsc',
          provider: window.BinanceChain,
        });
      }

      const phantom = window.phantom?.solana ?? (window.solana?.isPhantom ? window.solana : undefined);
      if (phantom) {
        found.push({
          id: 'phantom-solana',
          name: 'Phantom',
          network: 'solana',
          solanaProvider: phantom,
        });
      }
      const solflare = window.solflare ?? (window.solana?.isSolflare ? window.solana : undefined);
      if (solflare && solflare !== phantom) {
        found.push({
          id: 'solflare-solana',
          name: 'Solflare',
          network: 'solana',
          solanaProvider: solflare,
        });
      }

      resolve(found);
    }, 180);
  });
}

export async function switchEvmChain(targetNetwork: 'ethereum' | 'bsc' | 'polygon'): Promise<void> {
  if (!window.ethereum) return;
  const cfg = NETWORK_REGISTRY[targetNetwork];
  if (!cfg.chainIdHex) return;
  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{chainId: cfg.chainIdHex}],
    });
  } catch (err) {
    const code = (err as {code?: number})?.code;
    if (code === 4902 && cfg.rpcUrls) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: cfg.chainIdHex,
            chainName: cfg.label,
            nativeCurrency: {name: cfg.nativeSymbol, symbol: cfg.nativeSymbol, decimals: 18},
            rpcUrls: cfg.rpcUrls,
            blockExplorerUrls: [cfg.explorerAddressUrl.replace('/address/', '')],
          },
        ],
      });
    }
  }
}

export async function connectInjectedWallet(
  wallet: DetectedWallet,
  preferredEvmNetwork?: 'ethereum' | 'bsc' | 'polygon'
): Promise<{
  address: string;
  network: WalletNetwork;
  providerName: string;
}> {
  if (wallet.provider) {
    const accounts = (await wallet.provider.request({
      method: 'eth_requestAccounts',
    })) as string[];
    const address = accounts?.[0]?.trim();
    if (!address || !NETWORK_REGISTRY.ethereum.addressRegex.test(address)) {
      throw new Error('No se recibió una dirección EVM válida.');
    }
    const targetNet = preferredEvmNetwork || (wallet.network === 'bsc' ? 'bsc' : 'ethereum');
    return {address, network: targetNet, providerName: wallet.name};
  }

  if (wallet.network === 'solana' && wallet.solanaProvider) {
    const res = await wallet.solanaProvider.connect();
    const address = res?.publicKey?.toString()?.trim();
    if (!address || !NETWORK_REGISTRY.solana.addressRegex.test(address)) {
      throw new Error('No se recibió una dirección válida de Solana.');
    }
    return {address, network: 'solana', providerName: wallet.name};
  }

  throw new Error('Esta billetera no está disponible en este navegador.');
}

export async function sendDirectEvmTransfer(params: {
  network: 'ethereum' | 'bsc' | 'polygon';
  fromAddress: string;
  toAddress: string;
  amount: number;
}): Promise<string> {
  if (!window.ethereum) {
    throw new Error('Necesitas una extensión compatible (MetaMask, Rabby, Trust o Coinbase Wallet) para firmar el envío.');
  }
  if (!validateAddress(params.network, params.fromAddress) || !validateAddress(params.network, params.toAddress)) {
    throw new Error('Dirección de origen o destino inválida.');
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Monto inválido.');
  }

  await switchEvmChain(params.network);
  const weiBigInt = BigInt(Math.round(params.amount * 1e9)) * BigInt(1e9);
  const valueHex = `0x${weiBigInt.toString(16)}`;

  const txHash = (await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{from: params.fromAddress, to: params.toAddress, value: valueHex}],
  })) as string;

  return txHash;
}

function makeWalletId(network: WalletNetwork, address: string): string {
  return `w_${network}_${address.toLowerCase().slice(0, 12)}_${address.toLowerCase().slice(-6)}`;
}

export async function saveWalletToFirestore(params: {
  uid: string;
  network: WalletNetwork;
  address: string;
  label: string;
  providerName: string;
  connectionType: 'injected' | 'manual';
}): Promise<ConnectedWalletDoc> {
  const cleanAddress = params.address.trim();
  const walletId = makeWalletId(params.network, cleanAddress);
  const cleanLabel = params.label.trim().slice(0, 60) || NETWORK_REGISTRY[params.network].label;
  const cleanProvider = params.providerName.trim().slice(0, 60) || 'Dirección pública';
  const path = `users/${params.uid}/wallets/${walletId}`;

  try {
    await setDoc(doc(db, 'users', params.uid, 'wallets', walletId), {
      walletId,
      ownerId: params.uid,
      network: params.network,
      address: cleanAddress,
      label: cleanLabel,
      providerName: cleanProvider,
      connectionType: params.connectionType,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return {
    walletId,
    ownerId: params.uid,
    network: params.network,
    address: cleanAddress,
    label: cleanLabel,
    providerName: cleanProvider,
    connectionType: params.connectionType,
  };
}

export async function removeWalletFromFirestore(uid: string, walletId: string): Promise<void> {
  const path = `users/${uid}/wallets/${walletId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wallets', walletId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
