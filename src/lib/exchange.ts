import type {User} from 'firebase/auth';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {db, handleFirestoreError, OperationType} from './firebase';
import {roundAmount} from './format';
import {
  TRADING_FEE_RATE,
  type AssetSymbol,
  type FiatCurrency,
  type LimitOrderDoc,
  type MarketPrice,
} from '../types';

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now()}_${rand}`;
}

export const STARTER_BALANCES: Record<AssetSymbol, number> = {
  USDC: 25000,
  BTC: 0.15,
  ETH: 2.5,
  BNB: 0,
  SOL: 15,
  POL: 0,
  XRP: 0,
  ADA: 0,
  LINK: 0,
  DOT: 0,
};

export async function ensureUserWallet(user: User): Promise<void> {
  const uid = user.uid;
  const userRef = doc(db, 'users', uid);
  const publicRef = doc(db, 'publicProfiles', uid);

  let snap;
  let pubSnap;
  try {
    [snap, pubSnap] = await Promise.all([getDoc(userRef), getDoc(publicRef)]);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Usuario Orbis').slice(0, 80);
  const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;

  if (!snap.exists()) {
    const batch = writeBatch(db);
    const profilePayload: Record<string, unknown> = {
      uid,
      displayName,
      country: '',
      bio: '',
      preferredCurrency: 'USD',
      walletInitialized: true,
      isSuspended: false,
      blockedUserIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      profilePayload.photoURL = photoURL;
    }
    batch.set(userRef, profilePayload);

    if (!pubSnap.exists()) {
      batch.set(publicRef, {
        uid,
        displayName,
        country: '',
        bio: '',
        ratingSum: 0,
        ratingCount: 0,
        completedTrades: 0,
        isSuspended: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    (Object.entries(STARTER_BALANCES) as [AssetSymbol, number][]).forEach(([symbol, amount]) => {
      const balRef = doc(db, 'users', uid, 'balances', symbol);
      batch.set(balRef, {
        symbol,
        ownerId: uid,
        amount,
        updatedAt: serverTimestamp(),
      });
    });

    const txId = makeSafeId('tx_init');
    const txRef = doc(db, 'users', uid, 'transactions', txId);
    batch.set(txRef, {
      txId,
      ownerId: uid,
      type: 'deposit',
      fromSymbol: 'VIRTUAL',
      fromAmount: 25000,
      toSymbol: 'USDC',
      toAmount: 25000,
      rate: 1,
      feeUsd: 0,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
    return;
  }

  if (!pubSnap.exists()) {
    try {
      const batch = writeBatch(db);
      batch.set(publicRef, {
        uid,
        displayName,
        country: '',
        bio: '',
        ratingSum: 0,
        ratingCount: 0,
        completedTrades: 0,
        isSuspended: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch {
      // Non-fatal if user email not yet verified
    }
  }

  const data = snap.data();
  if (!data?.walletInitialized) {
    const batch = writeBatch(db);
    batch.update(userRef, {
      walletInitialized: true,
      updatedAt: serverTimestamp(),
    });
    (Object.entries(STARTER_BALANCES) as [AssetSymbol, number][]).forEach(([symbol, amount]) => {
      const balRef = doc(db, 'users', uid, 'balances', symbol);
      batch.set(balRef, {
        symbol,
        ownerId: uid,
        amount,
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }
}

export async function updatePreferredCurrency(uid: string, currency: FiatCurrency): Promise<void> {
  const userRef = doc(db, 'users', uid);
  try {
    await updateDoc(userRef, {
      preferredCurrency: currency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function depositVirtualUsdc(uid: string, amount: number): Promise<string> {
  const safeAmount = roundAmount(Math.min(Math.max(amount, 1), 50000), 2);
  const balRef = doc(db, 'users', uid, 'balances', 'USDC');
  const txId = makeSafeId('tx_dep');
  const txRef = doc(db, 'users', uid, 'transactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const balSnap = await tx.get(balRef);
      const currentAmount = balSnap.exists() ? Number(balSnap.data().amount || 0) : 0;
      const nextAmount = roundAmount(currentAmount + safeAmount, 6);

      if (balSnap.exists()) {
        tx.update(balRef, {
          amount: nextAmount,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(balRef, {
          symbol: 'USDC',
          ownerId: uid,
          amount: nextAmount,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(txRef, {
        txId,
        ownerId: uid,
        type: 'deposit',
        fromSymbol: 'VIRTUAL',
        fromAmount: safeAmount,
        toSymbol: 'USDC',
        toAmount: safeAmount,
        rate: 1,
        feeUsd: 0,
        createdAt: serverTimestamp(),
      });
    });
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/balances/USDC`);
  }
}

export interface SwapExecutionParams {
  uid: string;
  fromAsset: MarketPrice;
  toAsset: MarketPrice;
  fromAmount: number;
}

export interface SwapExecutionResult {
  txId: string;
  toAmount: number;
  rate: number;
  feeUsd: number;
}

export async function executeInstantSwap({
  uid,
  fromAsset,
  toAsset,
  fromAmount,
}: SwapExecutionParams): Promise<SwapExecutionResult> {
  const cleanFromAmount = roundAmount(fromAmount, 8);
  if (cleanFromAmount <= 0) throw new Error('Ingresa una cantidad válida mayor a cero.');
  if (fromAsset.symbol === toAsset.symbol) throw new Error('Selecciona dos monedas distintas.');

  const rate = fromAsset.priceUsd / toAsset.priceUsd;
  const grossToAmount = cleanFromAmount * rate;
  const toAmount = roundAmount(grossToAmount * (1 - TRADING_FEE_RATE), 8);
  const feeUsd = roundAmount(cleanFromAmount * fromAsset.priceUsd * TRADING_FEE_RATE, 4);

  const fromRef = doc(db, 'users', uid, 'balances', fromAsset.symbol);
  const toRef = doc(db, 'users', uid, 'balances', toAsset.symbol);
  const txId = makeSafeId('tx_swap');
  const txRef = doc(db, 'users', uid, 'transactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
      const currentFrom = fromSnap.exists() ? Number(fromSnap.data().amount || 0) : 0;
      if (currentFrom + 1e-10 < cleanFromAmount) {
        throw new Error(`INSUFFICIENT_BALANCE:${fromAsset.symbol}`);
      }
      const currentTo = toSnap.exists() ? Number(toSnap.data().amount || 0) : 0;

      const nextFrom = roundAmount(Math.max(0, currentFrom - cleanFromAmount), 8);
      const nextTo = roundAmount(currentTo + toAmount, 8);

      tx.update(fromRef, {
        amount: nextFrom,
        updatedAt: serverTimestamp(),
      });

      if (toSnap.exists()) {
        tx.update(toRef, {
          amount: nextTo,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(toRef, {
          symbol: toAsset.symbol,
          ownerId: uid,
          amount: nextTo,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(txRef, {
        txId,
        ownerId: uid,
        type: 'swap',
        fromSymbol: fromAsset.symbol,
        fromAmount: cleanFromAmount,
        toSymbol: toAsset.symbol,
        toAmount,
        rate: roundAmount(rate, 8),
        feeUsd,
        createdAt: serverTimestamp(),
      });
    });

    return {txId, toAmount, rate, feeUsd};
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('INSUFFICIENT_BALANCE:')) {
      throw new Error(`Saldo insuficiente de ${fromAsset.symbol} para completar este intercambio.`);
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/transactions/${txId}`);
  }
}

export async function placeLimitOrder(params: {
  uid: string;
  fromSymbol: AssetSymbol;
  toSymbol: AssetSymbol;
  fromAmount: number;
  targetRate: number;
}): Promise<string> {
  const {uid, fromSymbol, toSymbol, fromAmount, targetRate} = params;
  const cleanFrom = roundAmount(fromAmount, 8);
  const cleanRate = roundAmount(targetRate, 8);
  const estimatedToAmount = roundAmount(cleanFrom * cleanRate * (1 - TRADING_FEE_RATE), 8);

  const fromRef = doc(db, 'users', uid, 'balances', fromSymbol);
  const orderId = makeSafeId('ord');
  const orderRef = doc(db, 'users', uid, 'orders', orderId);

  try {
    await runTransaction(db, async (tx) => {
      const fromSnap = await tx.get(fromRef);
      const currentFrom = fromSnap.exists() ? Number(fromSnap.data().amount || 0) : 0;
      if (currentFrom + 1e-10 < cleanFrom) {
        throw new Error(`INSUFFICIENT_BALANCE:${fromSymbol}`);
      }

      tx.update(fromRef, {
        amount: roundAmount(Math.max(0, currentFrom - cleanFrom), 8),
        updatedAt: serverTimestamp(),
      });

      tx.set(orderRef, {
        orderId,
        ownerId: uid,
        fromSymbol,
        fromAmount: cleanFrom,
        toSymbol,
        targetRate: cleanRate,
        estimatedToAmount,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    return orderId;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('INSUFFICIENT_BALANCE:')) {
      throw new Error(`Saldo insuficiente de ${fromSymbol} para reservar esta orden límite.`);
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/orders/${orderId}`);
  }
}

export async function cancelLimitOrder(uid: string, order: LimitOrderDoc): Promise<void> {
  const orderRef = doc(db, 'users', uid, 'orders', order.orderId);
  const fromRef = doc(db, 'users', uid, 'balances', order.fromSymbol);
  const txId = makeSafeId('tx_cancel');
  const txRef = doc(db, 'users', uid, 'transactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const [ordSnap, fromSnap] = await Promise.all([tx.get(orderRef), tx.get(fromRef)]);
      if (!ordSnap.exists() || ordSnap.data().status !== 'open') {
        throw new Error('ORDER_NOT_OPEN');
      }
      const currentFrom = fromSnap.exists() ? Number(fromSnap.data().amount || 0) : 0;

      tx.update(orderRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });

      if (fromSnap.exists()) {
        tx.update(fromRef, {
          amount: roundAmount(currentFrom + order.fromAmount, 8),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(fromRef, {
          symbol: order.fromSymbol,
          ownerId: uid,
          amount: roundAmount(order.fromAmount, 8),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(txRef, {
        txId,
        ownerId: uid,
        type: 'limit_cancel',
        fromSymbol: order.toSymbol,
        fromAmount: order.estimatedToAmount,
        toSymbol: order.fromSymbol,
        toAmount: order.fromAmount,
        rate: order.targetRate,
        feeUsd: 0,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'ORDER_NOT_OPEN') {
      throw new Error('Esta orden ya no está abierta.');
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/orders/${order.orderId}`);
  }
}

export async function fillLimitOrder(
  uid: string,
  order: LimitOrderDoc,
  fromAssetPriceUsd: number
): Promise<void> {
  const orderRef = doc(db, 'users', uid, 'orders', order.orderId);
  const toRef = doc(db, 'users', uid, 'balances', order.toSymbol);
  const txId = makeSafeId('tx_fill');
  const txRef = doc(db, 'users', uid, 'transactions', txId);
  const feeUsd = roundAmount(order.fromAmount * fromAssetPriceUsd * TRADING_FEE_RATE, 4);

  try {
    await runTransaction(db, async (tx) => {
      const [ordSnap, toSnap] = await Promise.all([tx.get(orderRef), tx.get(toRef)]);
      if (!ordSnap.exists() || ordSnap.data().status !== 'open') {
        throw new Error('ORDER_NOT_OPEN');
      }
      const currentTo = toSnap.exists() ? Number(toSnap.data().amount || 0) : 0;

      tx.update(orderRef, {
        status: 'filled',
        updatedAt: serverTimestamp(),
      });

      if (toSnap.exists()) {
        tx.update(toRef, {
          amount: roundAmount(currentTo + order.estimatedToAmount, 8),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(toRef, {
          symbol: order.toSymbol,
          ownerId: uid,
          amount: roundAmount(order.estimatedToAmount, 8),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(txRef, {
        txId,
        ownerId: uid,
        type: 'limit_fill',
        fromSymbol: order.fromSymbol,
        fromAmount: order.fromAmount,
        toSymbol: order.toSymbol,
        toAmount: order.estimatedToAmount,
        rate: order.targetRate,
        feeUsd,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'ORDER_NOT_OPEN') {
      throw new Error('Esta orden ya fue ejecutada o cancelada.');
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/orders/${order.orderId}`);
  }
}
