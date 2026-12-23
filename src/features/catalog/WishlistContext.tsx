/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { repositories } from '../../services/repositories';
import { useAuth } from '../../app/authContext';

const WISHLIST_KEY = 'alpona_wishlist_v1';
const RECENT_KEY = 'alpona_recent_v1';

interface WishlistContextValue {
  wishlistIds: string[];
  recentSlugs: string[];
  lastClearedCount: number;
  isWishlisted: (productId: string) => boolean;
  addToWishlist: (productId: string) => void;
  toggleWishlist: (productId: string) => void;
  clearWishlist: () => void;
  undoClearWishlist: () => void;
  dismissClearUndo: () => void;
  recordViewed: (slug: string) => void;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

function loadArray(key: string): string[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
  }
  return [];
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => loadArray(WISHLIST_KEY));
  const [recentSlugs, setRecentSlugs] = useState<string[]>(() => loadArray(RECENT_KEY));
  const [lastClearedIds, setLastClearedIds] = useState<string[] | null>(null);

  // Sync wishlist from backend when running in API mode and authenticated.
  useEffect(() => {
    if (repositories.dataSource !== 'api' || !session) return;
    let cancelled = false;
    void repositories.wishlist
      .list(session)
      .then((rows) => {
        if (cancelled) return;
        const ids = rows.map((r) => r.productId);
        setWishlistIds(ids);
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(ids));
        }
      })
      .catch(() => {
        // keep localStorage fallback
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlistIds));
    }
  }, [wishlistIds]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(recentSlugs));
    }
  }, [recentSlugs]);

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds],
  );

  const addToWishlist = useCallback((productId: string) => {
    setLastClearedIds(null);
    setWishlistIds((prev) => (prev.includes(productId) ? prev : [productId, ...prev]));
    if (repositories.dataSource === 'api' && session) {
      void repositories.wishlist.add(session, productId).catch(() => undefined);
    }
  }, [session]);

  const toggleWishlist = useCallback((productId: string) => {
    setLastClearedIds(null);
    setWishlistIds((prev) => {
      const next = prev.includes(productId) ? prev.filter((id) => id !== productId) : [productId, ...prev];
      return next;
    });
    if (repositories.dataSource === 'api' && session) {
      const isCurrentlyIn = wishlistIds.includes(productId);
      if (isCurrentlyIn) {
        void repositories.wishlist.remove(session, productId).catch(() => undefined);
      } else {
        void repositories.wishlist.add(session, productId).catch(() => undefined);
      }
    }
  }, [session, wishlistIds]);

  const clearWishlist = useCallback(() => {
    setWishlistIds((prev) => {
      if (prev.length > 0) {
        setLastClearedIds(prev);
      }
      return [];
    });
  }, []);

  const undoClearWishlist = useCallback(() => {
    if (!lastClearedIds || lastClearedIds.length === 0) return;
    const restored = lastClearedIds;
    setLastClearedIds(null);
    setWishlistIds((prev) => {
      const merged = [...restored];
      for (const id of prev) {
        if (!merged.includes(id)) merged.push(id);
      }
      return merged;
    });
  }, [lastClearedIds]);

  const dismissClearUndo = useCallback(() => {
    setLastClearedIds(null);
  }, []);

  const recordViewed = useCallback((slug: string) => {
    setRecentSlugs((prev) => {
      if (prev[0] === slug) return prev;
      return [slug, ...prev.filter((s) => s !== slug)].slice(0, 6);
    });
  }, []);

  return (
    <WishlistContext.Provider
      value={{
        wishlistIds,
        recentSlugs,
        lastClearedCount: lastClearedIds?.length ?? 0,
        isWishlisted,
        addToWishlist,
        toggleWishlist,
        clearWishlist,
        undoClearWishlist,
        dismissClearUndo,
        recordViewed,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used inside WishlistProvider');
  return ctx;
}
