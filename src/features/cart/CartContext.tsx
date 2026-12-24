/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { mockDbStore } from '../../services/mockDb';
import type { CartItem } from '../../shared/types/domain';
import { validateAndPriceCart, type CartValidationResult } from './cartMath';

import { repositories } from '../../services/repositories';

const CART_STORAGE_KEY = 'alpona_cart_v1';

interface StoredCartState {
  items: CartItem[];
  couponCode: string | null;
  deliveryZoneId: string;
  pickupOutletId: string;
}

interface RemovedCartSnapshot {
  item: CartItem;
  productName: string;
}

interface CartContextValue {
  items: CartItem[];
  totalUnits: number;
  couponCode: string | null;
  deliveryZoneId: string;
  pickupOutletId: string;
  drawerOpen: boolean;
  validation: CartValidationResult;
  lastRemoved: RemovedCartSnapshot | null;
  setDrawerOpen: (open: boolean) => void;
  addItem: (variantSku: string, qty: number, options?: { openDrawer?: boolean }) => void;
  addManyItems: (
    entries: ReadonlyArray<{ variantSku: string; qty: number }>,
    options?: { openDrawer?: boolean },
  ) => void;
  updateQty: (variantSku: string, qty: number) => void;
  removeItem: (variantSku: string, productName?: string) => void;
  undoRemove: () => void;
  dismissUndo: () => void;
  applyCoupon: (code: string | null) => void;
  setDeliveryZoneId: (zoneId: string) => void;
  setPickupOutletId: (outletId: string) => void;
  clearCart: () => void;
  revalidate: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function loadStoredCart(): StoredCartState {
  if (typeof window !== 'undefined' && window.localStorage) {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<StoredCartState>;
        return {
          items: Array.isArray(parsed.items) ? parsed.items : [],
          couponCode: parsed.couponCode ?? null,
          deliveryZoneId: parsed.deliveryZoneId ?? 'zone-dhaka',
          pickupOutletId: parsed.pickupOutletId ?? 'out-dhn',
        };
      } catch {
        // Ignore malformed localStorage
      }
    }
  }
  return {
    items: [],
    couponCode: null,
    deliveryZoneId: 'zone-dhaka',
    pickupOutletId: 'out-dhn',
  };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StoredCartState>(loadStoredCart);
  const [drawerOpen, setDrawerOpenState] = useState(false);
  const [lastRemoved, setLastRemoved] = useState<RemovedCartSnapshot | null>(null);
  const [validationTick, setValidationTick] = useState(0);
  const [apiValidation, setApiValidation] = useState<any>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state));
    }
  }, [state]);

  // In API mode, fetch authoritative totals from backend
  useEffect(() => {
    if (repositories.dataSource !== 'api') return;
    if (state.items.length === 0) {
      setApiValidation(null);
      return;
    }
    let cancelled = false;
    void repositories.cart
      .validate({
        outletId: state.pickupOutletId || 'out-dhn',
        items: state.items.map((i) => ({ sku: i.variantSku, quantity: i.qty })),
        couponCode: state.couponCode,
        deliveryZoneId: state.deliveryZoneId,
      })
      .then((res) => {
        if (!cancelled) setApiValidation(res);
      })
      .catch(() => {
        if (!cancelled) setApiValidation(null);
      });
    return () => {
      cancelled = true;
    };
  }, [state, validationTick]);

  const revalidate = useCallback(() => {
    setValidationTick((n) => n + 1);
  }, []);

  const setDrawerOpen = useCallback((open: boolean) => {
    if (open) {
      setValidationTick((n) => n + 1);
    }
    setDrawerOpenState(open);
  }, []);

  const addItem = useCallback(
    (variantSku: string, qty: number, options?: { openDrawer?: boolean }) => {
      setState((prev) => {
        const existing = prev.items.find((i) => i.variantSku === variantSku);
        const nextItems = existing
          ? prev.items.map((i) =>
              i.variantSku === variantSku ? { ...i, qty: Math.min(5, i.qty + qty) } : i,
            )
          : [...prev.items, { variantSku, qty: Math.min(5, Math.max(1, qty)) }];
        return { ...prev, items: nextItems };
      });
      setValidationTick((n) => n + 1);
      if (options?.openDrawer ?? true) {
        setDrawerOpenState(true);
      }
    },
    [],
  );

  const addManyItems = useCallback(
    (
      entries: ReadonlyArray<{ variantSku: string; qty: number }>,
      options?: { openDrawer?: boolean },
    ) => {
      if (entries.length === 0) return;
      setState((prev) => {
        let nextItems = [...prev.items];
        for (const entry of entries) {
          const existing = nextItems.find((i) => i.variantSku === entry.variantSku);
          if (existing) {
            nextItems = nextItems.map((i) =>
              i.variantSku === entry.variantSku
                ? { ...i, qty: Math.min(5, i.qty + entry.qty) }
                : i,
            );
          } else {
            nextItems.push({
              variantSku: entry.variantSku,
              qty: Math.min(5, Math.max(1, entry.qty)),
            });
          }
        }
        return { ...prev, items: nextItems };
      });
      setValidationTick((n) => n + 1);
      if (options?.openDrawer ?? true) {
        setDrawerOpenState(true);
      }
    },
    [],
  );

  const updateQty = useCallback((variantSku: string, qty: number) => {
    if (qty <= 0) {
      setState((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.variantSku !== variantSku),
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.variantSku === variantSku ? { ...i, qty: Math.min(5, qty) } : i,
      ),
    }));
    setValidationTick((n) => n + 1);
  }, []);

  const removeItem = useCallback((variantSku: string, productName = variantSku) => {
    setState((prev) => {
      const target = prev.items.find((i) => i.variantSku === variantSku);
      if (target) {
        setLastRemoved({ item: target, productName });
      }
      return {
        ...prev,
        items: prev.items.filter((i) => i.variantSku !== variantSku),
      };
    });
    setValidationTick((n) => n + 1);
  }, []);

  const undoRemove = useCallback(() => {
    if (!lastRemoved) return;
    const snap = lastRemoved;
    setLastRemoved(null);
    setState((prev) => {
      const exists = prev.items.some((i) => i.variantSku === snap.item.variantSku);
      if (exists) return prev;
      return { ...prev, items: [...prev.items, snap.item] };
    });
    setValidationTick((n) => n + 1);
  }, [lastRemoved]);

  const dismissUndo = useCallback(() => setLastRemoved(null), []);

  const applyCoupon = useCallback((code: string | null) => {
    setState((prev) => ({
      ...prev,
      couponCode: code ? code.trim().toUpperCase() : null,
    }));
    setValidationTick((n) => n + 1);
  }, []);

  const setDeliveryZoneId = useCallback((zoneId: string) => {
    setState((prev) => ({ ...prev, deliveryZoneId: zoneId }));
    setValidationTick((n) => n + 1);
  }, []);

  const setPickupOutletId = useCallback((outletId: string) => {
    setState((prev) => ({ ...prev, pickupOutletId: outletId }));
    setValidationTick((n) => n + 1);
  }, []);

  const clearCart = useCallback(() => {
    setState((prev) => ({ ...prev, items: [], couponCode: null }));
    setLastRemoved(null);
  }, []);

  const validation = useMemo(() => {
    void validationTick;
    const db = mockDbStore.getDb();
    const imageMap = new Map<string, string>();
    for (const img of db.productImages) {
      imageMap.set(`${img.productId}::${img.colorName}`, img.url);
    }
    const coupon = state.couponCode
      ? db.coupons.find((c) => c.code.toUpperCase() === state.couponCode?.toUpperCase()) ?? null
      : null;
    const deliveryZone =
      db.deliveryZones.find((z) => z.id === state.deliveryZoneId) ?? db.deliveryZones[0] ?? null;

    const outletScope =
      deliveryZone?.code === 'OUTLET_PICKUP' ? state.pickupOutletId : undefined;

    const res = validateAndPriceCart({
      items: state.items,
      products: db.products,
      variants: db.variants,
      inventory: db.inventory,
      productImageByProductAndColor: imageMap,
      coupon,
      deliveryZone,
      vatRatePercent: db.settings.vatRatePercent,
      maxQtyPerVariant: db.settings.maxQtyPerVariantPerOrder,
      outletId: outletScope,
    });

    if (state.couponCode && !coupon) {
      return {
        ...res,
        couponError: `Coupon code "${state.couponCode}" is not valid.`,
      };
    }

    if (repositories.dataSource === 'api' && apiValidation) {
      const apiLines = res.lines.map((line: any) => ({
        ...line,
        issue: 'ok' as const,
        unitPricePoisha: apiValidation.items.find((i: any) => i.sku === line.variantSku)?.unitPricePoisha ?? line.unitPricePoisha,
        lineTotalPoisha: apiValidation.items.find((i: any) => i.sku === line.variantSku)?.lineTotalPoisha ?? line.lineTotalPoisha,
      }));
      return {
        ...res,
        lines: apiLines,
        hasIssues: false,
        subtotalPoisha: apiValidation.subtotalPoisha,
        discountPoisha: apiValidation.discountPoisha,
        vatPoisha: apiValidation.vatPoisha,
        deliveryFeePoisha: apiValidation.deliveryFeePoisha,
        grandTotalPoisha: apiValidation.grandTotalPoisha,
        couponError: null,
      };
    }

    return res;
  }, [state, validationTick, apiValidation]);

  const totalUnits = useMemo(
    () => state.items.reduce((sum, item) => sum + item.qty, 0),
    [state.items],
  );

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        totalUnits,
        couponCode: state.couponCode,
        deliveryZoneId: state.deliveryZoneId,
        pickupOutletId: state.pickupOutletId,
        drawerOpen,
        validation,
        lastRemoved,
        setDrawerOpen,
        addItem,
        addManyItems,
        updateQty,
        removeItem,
        undoRemove,
        dismissUndo,
        applyCoupon,
        setDeliveryZoneId,
        setPickupOutletId,
        clearCart,
        revalidate,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
