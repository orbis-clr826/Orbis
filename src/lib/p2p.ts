import {
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {db, handleFirestoreError, OperationType} from './firebase';
import {roundAmount} from './format';
import type {
  P2pAssetSymbol,
  P2pOfferDoc,
  PlatformConfigDoc,
  ProposalDoc,
  ReportStatus,
  ReportTargetType,
  WalletNetwork,
} from '../types';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function publishP2pOffer(params: {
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
  terms: string;
  feeBps: number;
  isFeatured: boolean;
  suspiciousFlag: boolean;
  suspiciousReason?: string;
}): Promise<string> {
  const offerId = makeId('p2p');
  const path = `p2pOffers/${offerId}`;
  const cleanOffer = roundAmount(params.offerAmount, 8);
  const cleanWant = roundAmount(params.wantAmount, 8);
  const exchangeRate = roundAmount(cleanWant / cleanOffer, 8);

  const payload: Record<string, unknown> = {
    offerId,
    creatorId: params.creatorId,
    creatorLabel: params.creatorLabel.trim().slice(0, 60) || 'Usuario',
    offerSymbol: params.offerSymbol,
    offerAmount: cleanOffer,
    offerNetwork: params.offerNetwork,
    creatorWallet: params.creatorWallet.trim(),
    wantSymbol: params.wantSymbol,
    wantAmount: cleanWant,
    wantNetwork: params.wantNetwork,
    creatorReceiveWallet: params.creatorReceiveWallet.trim(),
    exchangeRate,
    terms: params.terms.trim().slice(0, 500),
    feeBps: Math.max(0, Math.min(500, params.feeBps)),
    isFeatured: params.isFeatured,
    suspiciousFlag: params.suspiciousFlag,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.suspiciousFlag && params.suspiciousReason) {
    payload.suspiciousReason = params.suspiciousReason.slice(0, 200);
  }

  try {
    await setDoc(doc(db, 'p2pOffers', offerId), payload);
    return offerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptP2pOfferToEscrow(params: {
  offerId: string;
  counterpartyId: string;
  counterpartyLabel: string;
  counterpartyWallet: string;
  counterpartyReceiveWallet: string;
}): Promise<void> {
  const path = `p2pOffers/${params.offerId}`;
  try {
    await updateDoc(doc(db, 'p2pOffers', params.offerId), {
      status: 'escrow_pending',
      counterpartyId: params.counterpartyId,
      counterpartyLabel: params.counterpartyLabel.trim().slice(0, 60) || 'Usuario',
      counterpartyWallet: params.counterpartyWallet.trim(),
      counterpartyReceiveWallet: params.counterpartyReceiveWallet.trim(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelP2pOffer(offerId: string): Promise<void> {
  const path = `p2pOffers/${offerId}`;
  try {
    await updateDoc(doc(db, 'p2pOffers', offerId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function disputeP2pOffer(offerId: string): Promise<void> {
  const path = `p2pOffers/${offerId}`;
  try {
    await updateDoc(doc(db, 'p2pOffers', offerId), {
      status: 'disputed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordVerifiedTx(params: {
  offer: P2pOfferDoc;
  role: 'creator' | 'counterparty';
  txHash: string;
}): Promise<{completed: boolean}> {
  const path = `p2pOffers/${params.offer.offerId}`;
  const otherVerified =
    params.role === 'creator'
      ? Boolean(params.offer.counterpartyTxVerified)
      : Boolean(params.offer.creatorTxVerified);
  const completed = otherVerified;

  const updates: Record<string, unknown> =
    params.role === 'creator'
      ? {
          creatorTxHash: params.txHash.trim(),
          creatorTxVerified: true,
          status: completed ? 'completed' : 'escrow_pending',
          updatedAt: serverTimestamp(),
        }
      : {
          counterpartyTxHash: params.txHash.trim(),
          counterpartyTxVerified: true,
          status: completed ? 'completed' : 'escrow_pending',
          updatedAt: serverTimestamp(),
        };

  try {
    await updateDoc(doc(db, 'p2pOffers', params.offer.offerId), updates);
    if (completed) {
      await Promise.all([
        updateDoc(doc(db, 'publicProfiles', params.offer.creatorId), {
          completedTrades: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined),
        params.offer.counterpartyId
          ? updateDoc(doc(db, 'publicProfiles', params.offer.counterpartyId), {
              completedTrades: increment(1),
              updatedAt: serverTimestamp(),
            }).catch(() => undefined)
          : Promise.resolve(),
      ]);
    }
    return {completed};
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitProposal(params: {
  offerId: string;
  proposerId: string;
  proposerLabel: string;
  proposerWallet: string;
  proposerReceiveWallet: string;
  proposedWantAmount: number;
  message: string;
}): Promise<string> {
  const proposalId = makeId('prop');
  const path = `p2pOffers/${params.offerId}/proposals/${proposalId}`;
  try {
    await setDoc(doc(db, 'p2pOffers', params.offerId, 'proposals', proposalId), {
      proposalId,
      offerId: params.offerId,
      proposerId: params.proposerId,
      proposerLabel: params.proposerLabel.trim().slice(0, 60) || 'Usuario',
      proposerWallet: params.proposerWallet.trim(),
      proposerReceiveWallet: params.proposerReceiveWallet.trim(),
      proposedWantAmount: roundAmount(params.proposedWantAmount, 8),
      message: params.message.trim().slice(0, 300),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return proposalId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptProposal(offer: P2pOfferDoc, proposal: ProposalDoc): Promise<void> {
  const batch = writeBatch(db);
  const newRate = roundAmount(proposal.proposedWantAmount / offer.offerAmount, 8);

  batch.update(doc(db, 'p2pOffers', offer.offerId, 'proposals', proposal.proposalId), {
    status: 'accepted',
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'p2pOffers', offer.offerId), {
    status: 'escrow_pending',
    wantAmount: proposal.proposedWantAmount,
    exchangeRate: newRate,
    counterpartyId: proposal.proposerId,
    counterpartyLabel: proposal.proposerLabel,
    counterpartyWallet: proposal.proposerWallet,
    counterpartyReceiveWallet: proposal.proposerReceiveWallet,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `p2pOffers/${offer.offerId}`);
  }
}

export async function rejectProposal(offerId: string, proposalId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'p2pOffers', offerId, 'proposals', proposalId), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `p2pOffers/${offerId}/proposals/${proposalId}`);
  }
}

export async function submitUserReview(params: {
  targetUserId: string;
  authorId: string;
  authorLabel: string;
  offerId: string;
  rating: number;
  comment: string;
}): Promise<void> {
  const reviewId = `rev_${params.offerId}_${params.authorId}`;
  const clampedRating = Math.max(1, Math.min(5, Math.round(params.rating)));
  const targetRef = doc(db, 'publicProfiles', params.targetUserId);

  try {
    const snap = await getDoc(targetRef);
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', params.targetUserId, 'reviews', reviewId), {
      reviewId,
      targetUserId: params.targetUserId,
      authorId: params.authorId,
      authorLabel: params.authorLabel.trim().slice(0, 60) || 'Usuario',
      offerId: params.offerId,
      rating: clampedRating,
      comment: params.comment.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
    if (snap.exists()) {
      batch.update(targetRef, {
        ratingSum: increment(clampedRating),
        ratingCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.targetUserId}/reviews/${reviewId}`);
  }
}

export async function submitReport(params: {
  reporterId: string;
  reporterLabel: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details: string;
}): Promise<string> {
  const reportId = makeId('rep');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reportId,
      reporterId: params.reporterId,
      reporterLabel: params.reporterLabel.trim().slice(0, 60) || 'Usuario',
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason.trim().slice(0, 120),
      details: params.details.trim().slice(0, 500),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function toggleBlockedUser(
  uid: string,
  currentBlocked: string[],
  targetUid: string
): Promise<string[]> {
  const exists = currentBlocked.includes(targetUid);
  const next = exists
    ? currentBlocked.filter((id) => id !== targetUid)
    : [...currentBlocked, targetUid].slice(0, 100);
  try {
    await updateDoc(doc(db, 'users', uid), {
      blockedUserIds: next,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateAccountProfile(params: {
  uid: string;
  displayName: string;
  country: string;
  bio: string;
}): Promise<void> {
  const cleanName = params.displayName.trim().slice(0, 80) || 'Usuario';
  const cleanCountry = params.country.trim().slice(0, 80);
  const cleanBio = params.bio.trim().slice(0, 240);

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', params.uid), {
    displayName: cleanName,
    country: cleanCountry,
    bio: cleanBio,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicProfiles', params.uid), {
    displayName: cleanName,
    country: cleanCountry,
    bio: cleanBio,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.uid}`);
  }
}

// Admin operations
export async function adminSetUserSuspended(targetUid: string, isSuspended: boolean): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', targetUid), {
    isSuspended,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicProfiles', targetUid), {
    isSuspended,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminUpdateReport(
  reportId: string,
  status: ReportStatus,
  adminNote: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      adminNote: adminNote.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function adminCancelOffer(offerId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'p2pOffers', offerId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `p2pOffers/${offerId}`);
  }
}

export async function adminSavePlatformConfig(
  config: Omit<PlatformConfigDoc, 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'platformConfig', 'settings'), {
      feeBps: Math.max(0, Math.min(500, Math.round(config.feeBps))),
      featuredFeeUsd: Math.max(0, Math.min(500, Number(config.featuredFeeUsd))),
      enabledNetworks: config.enabledNetworks,
      enabledAssets: config.enabledAssets,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformConfig/settings');
  }
}
