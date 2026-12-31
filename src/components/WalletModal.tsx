import {useEffect, useState} from 'react';
import {AlertCircle, Loader2, QrCode, ShieldCheck, Wallet, X} from 'lucide-react';
import {
  connectInjectedWallet,
  detectNetworkFromAddress,
  discoverInjectedWallets,
  fetchWalletBalances,
  NETWORK_META,
  validateAddress,
  type DetectedWallet,
} from '../lib/wallets';
import {ALL_NETWORKS, WALLETCONNECT_PROJECT_ID} from '../config/networks';
import type {WalletNetwork} from '../types';

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  onConnected: (params: {
    network: WalletNetwork;
    address: string;
    label: string;
    providerName: string;
    connectionType: 'injected' | 'manual';
    initialBalances?: {symbol: string; amount: number}[];
  }) => Promise<void>;
}

export function WalletModal({open, onClose, onConnected}: WalletModalProps) {
  const [tab, setTab] = useState<'extensions' | 'manual' | 'walletconnect'>('extensions');
  const [detected, setDetected] = useState<DetectedWallet[]>([]);
  const [scanning, setScanning] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [evmTargetNetwork, setEvmTargetNetwork] = useState<'ethereum' | 'bsc' | 'polygon'>('ethereum');

  const [network, setNetwork] = useState<WalletNetwork>('ethereum');
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [manualBusy, setManualBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setScanning(true);
    let active = true;
    discoverInjectedWallets()
      .then((wallets) => {
        if (!active) return;
        setDetected(wallets);
        if (wallets.length === 0) {
          setTab('manual');
        }
      })
      .finally(() => {
        if (active) setScanning(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const handleConnectExtension = async (wallet: DetectedWallet) => {
    setError(null);
    setConnectingId(wallet.id);
    try {
      const connected = await connectInjectedWallet(
        wallet,
        wallet.provider ? evmTargetNetwork : undefined
      );
      const balances = await fetchWalletBalances(connected.network, connected.address).catch(() => []);
      await onConnected({
        network: connected.network,
        address: connected.address,
        label: `${connected.providerName} (${NETWORK_META[connected.network].shortLabel})`,
        providerName: connected.providerName,
        connectionType: 'injected',
        initialBalances: balances,
      });
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.toLowerCase().includes('rejected') || message.toLowerCase().includes('denied')) {
        setError('Conexión cancelada desde la billetera.');
      } else {
        setError(message || 'No se pudo conectar la extensión seleccionada.');
      }
    } finally {
      setConnectingId(null);
    }
  };

  const handleAddressChange = (val: string) => {
    setAddress(val);
    setError(null);
    const autoNet = detectNetworkFromAddress(val);
    if (autoNet && network !== 'bsc' && network !== 'polygon') {
      setNetwork(autoNet);
    }
  };

  const handleManualConnect = async () => {
    const cleanAddr = address.trim();
    if (!validateAddress(network, cleanAddr)) {
      setError(`La dirección no corresponde al formato válido de ${NETWORK_META[network].label}.`);
      return;
    }

    setError(null);
    setManualBusy(true);
    try {
      const balances = await fetchWalletBalances(network, cleanAddr);
      await onConnected({
        network,
        address: cleanAddr,
        label: label.trim() || `Billetera ${NETWORK_META[network].label}`,
        providerName: 'Dirección pública',
        connectionType: 'manual',
        initialBalances: balances,
      });
      setAddress('');
      setLabel('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo verificar el saldo de esa dirección.'
      );
    } finally {
      setManualBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="wallet-modal-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Conectar billetera
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ethereum, BNB Smart Chain, Polygon, Bitcoin y Solana.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('extensions');
              setError(null);
            }}
            className={`rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'extensions'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Extensiones ({detected.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('manual');
              setError(null);
            }}
            className={`rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'manual'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Dirección pública
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('walletconnect');
              setError(null);
            }}
            className={`rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
              tab === 'walletconnect'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            WalletConnect
          </button>
        </div>

        {tab === 'extensions' && (
          <div className="mt-5 space-y-3">
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Red EVM predeterminada (MetaMask, Rabby, Trust, Coinbase, Binance Web3)
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['ethereum', 'bsc', 'polygon'] as const).map((net) => (
                  <button
                    key={net}
                    type="button"
                    onClick={() => setEvmTargetNetwork(net)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                      evmTargetNetwork === net
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {NETWORK_META[net].label}
                  </button>
                ))}
              </div>
            </div>

            {scanning ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Buscando billeteras compatibles…
              </div>
            ) : detected.length === 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-5 text-center">
                <Wallet className="mx-auto h-6 w-6 text-slate-400 mb-2" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No se detectó una extensión en este navegador
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Usa la pestaña &ldquo;Dirección pública&rdquo; para vincular cualquier billetera (Ledger, Trust, Binance, Phantom, Exodus, MetaMask) y ver su saldo real.
                </p>
              </div>
            ) : (
              detected.map((wallet) => (
                <button
                  key={wallet.id}
                  type="button"
                  disabled={connectingId !== null}
                  onClick={() => void handleConnectExtension(wallet)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 px-4 py-3 text-left hover:border-blue-400 dark:hover:border-blue-500 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {wallet.icon ? (
                      <img
                        src={wallet.icon}
                        alt={wallet.name}
                        className="h-8 w-8 rounded-lg object-contain shrink-0"
                      />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0">
                        <Wallet className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {wallet.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {wallet.provider ? NETWORK_META[evmTargetNetwork].label : NETWORK_META[wallet.network].label}
                      </p>
                    </div>
                  </div>
                  {connectingId === wallet.id ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
                  ) : (
                    <span className="text-xs font-medium text-blue-700 dark:text-blue-400 shrink-0">
                      Conectar
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        )}

        {tab === 'manual' && (
          <div className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Red blockchain
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {ALL_NETWORKS.map((net) => (
                  <button
                    key={net}
                    type="button"
                    onClick={() => {
                      setNetwork(net);
                      setError(null);
                    }}
                    className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      network === net
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {NETWORK_META[net].shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-wallet-address"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Dirección pública ({NETWORK_META[network].label})
              </label>
              <input
                id="manual-wallet-address"
                type="text"
                value={address}
                onChange={(e) => handleAddressChange(e.target.value)}
                placeholder={NETWORK_META[network].placeholder}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 font-mono text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="manual-wallet-label"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Alias (opcional)
              </label>
              <input
                id="manual-wallet-label"
                type="text"
                maxLength={60}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ej. Mi Trust Wallet, Ledger Principal"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <button
              type="button"
              disabled={manualBusy || !address.trim()}
              onClick={() => void handleManualConnect()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {manualBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Verificar saldo real y vincular
            </button>
          </div>
        )}

        {tab === 'walletconnect' && (
          <div className="mt-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-5 text-center space-y-3">
            <QrCode className="mx-auto h-9 w-9 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              WalletConnect v2 (Emparejamiento móvil QR)
            </h3>
            {WALLETCONNECT_PROJECT_ID ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                Proyecto WalletConnect configurado. Puedes conectar billeteras móviles compatibles (Trust Wallet, Rainbow, Binance Web3, MetaMask Mobile).
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Para activar el código QR móvil de WalletConnect v2 en producción, configura tu{' '}
                <code className="font-mono text-[11px] bg-slate-200 dark:bg-slate-700 px-1 py-0.5 rounded">
                  VITE_WALLETCONNECT_PROJECT_ID
                </code>{' '}
                desde Reown Cloud en tus variables de entorno. Mientras tanto, puedes vincular cualquier billetera móvil usando la pestaña &ldquo;Dirección pública&rdquo;.
              </p>
            )}
            <button
              type="button"
              onClick={() => setTab('manual')}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Vincular por dirección pública
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-5 flex items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-4 text-[11px] text-slate-500 dark:text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Nunca solicitamos ni almacenamos frases semilla, contraseñas de billeteras ni claves privadas.</span>
        </div>
      </div>
    </div>
  );
}
