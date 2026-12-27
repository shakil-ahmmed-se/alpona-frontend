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
import type {
  CartItem,
  DeliveryZone,
  Outlet,
} from '../../shared/types/domain';
import {
  validateAndPriceCart,
  type CartValidationResult,
  type ValidatedCartLine,
} from './cartMath';

import { useAuth } from '../../app/authContext';
import { repositories } from '../../services/repositories';
import type { CartValidateResult } from '../../services/repositories/interfaces';

const CART_STORAGE_KEY = 'alpona_cart_v1';
const PICKUP_ZONE_ID = 'zone-pickup';

/** Synthetic pickup zone used when the API does not expose one. */
const PICKUP_ZONE: DeliveryZone = {
  id: PICKUP_ZONE_ID,
  code: 'OUTLET_PICKUP',
  nameEn: 'Outlet Pickup (Free)',
  nameBn: 'আউটলেট পিকআপ (ফ্রি)',
  feePoisha: 0,
  freeAbovePoisha: null,
};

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

interface ApiLineMeta {
  productSlug: string;
  productNameBn: string;
  colorHex: string;
  imageUrl: string;
  maxAllowedQty: number;
}

interface ApiCartState {
  loading: boolean;
  data: CartValidateResult | null;
  error: string | null;
  metaByVariantId: Record<string, ApiLineMeta>;
  metaBySku: Record<string, ApiLineMeta>;
}

const EMPTY_API_STATE: ApiCartState = {
  loading: false,
  data: null,
  error: null,
  metaByVariantId: {},
  metaBySku: {},
};

interface CartContextValue {
  items: CartItem[];
  totalUnits: number;
  couponCode: string | null;
  deliveryZoneId: string;
  pickupOutletId: string;
  drawerOpen: boolean;
  validation: CartValidationResult;
  lastRemoved: RemovedCartSnapshot | null;
  outlets: Outlet[];
  deliveryZones: DeliveryZone[];
  isPickup: boolean;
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

function defaultCartState(): StoredCartState {
  const isApi = repositories.dataSource === 'api';
  return {
    items: [],
    couponCode: null,
    deliveryZoneId: 'zone-dhaka',
    // Mock seeds use `out-dhn`; API seeds use `out-dhanmondi`. The effect below
    // always reconciles this with the live outlet list.
    pickupOutletId: isApi ? '' : 'out-dhn',
  };
}

function loadStoredCart(key: string): StoredCartState {
  const fallback = defaultCartState();
  if (typeof window !== 'undefined' && window.localStorage) {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<StoredCartState>;
        return {
          items: Array.isArray(parsed.items) ? parsed.items : [],
          couponCode: parsed.couponCode ?? null,
          deliveryZoneId: parsed.deliveryZoneId ?? fallback.deliveryZoneId,
          pickupOutletId: parsed.pickupOutletId ?? fallback.pickupOutletId,
        };
      } catch {
        // Ignore malformed localStorage
      }
    }
  }
  return fallback;
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    // Strip the "API <status>: " prefix added by the HTTP adapter.
    return err.message.replace(/^API \d+:\s*/, '');
  }
  return 'Unable to validate the bag right now.';
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const cartKey = session ? `alpona_cart_v1_${session.user.id}` : 'alpona_cart_v1_guest';
  const [state, setState] = useState<StoredCartState>(() => loadStoredCart(cartKey));
  const [drawerOpen, setDrawerOpenState] = useState(false);
  const [lastRemoved, setLastRemoved] = useState<RemovedCartSnapshot | null>(null);
  const [validationTick, setValidationTick] = useState(0);
  const [apiState, setApiState] = useState<ApiCartState>(EMPTY_API_STATE);
  const [outlets, setOutlets] = useState<Outlet[]>(() =>
    repositories.dataSource === 'mock' ? mockDbStore.getDb().outlets : [],
  );
  const [apiZones, setApiZones] = useState<DeliveryZone[]>(() =>
    repositories.dataSource === 'mock' ? mockDbStore.getDb().deliveryZones : [],
  );

  const isApi = repositories.dataSource === 'api';

  useEffect(() => {
    setState(loadStoredCart(cartKey));
  }, [cartKey]);

  // Load outlets + delivery zones from the active data source.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      repositories.settings.listOutlets().catch(() => []),
      repositories.settings.listDeliveryZones().catch(() => []),
    ]).then(([outletRows, zoneRows]) => {
      if (cancelled) return;
      if (outletRows.length > 0) setOutlets(outletRows);
      if (zoneRows.length > 0) setApiZones(zoneRows);
    });
    return () => {
      cancelled = true;
    };
  }, [validationTick]);

  // Reconcile the stored pickup outlet with the live outlet list.
  useEffect(() => {
    if (outlets.length === 0) return;
    if (!state.pickupOutletId || !outlets.some((o) => o.id === state.pickupOutletId)) {
      setState((prev) => ({ ...prev, pickupOutletId: outlets[0].id }));
    }
  }, [outlets, state.pickupOutletId]);

  const deliveryZones = useMemo(() => {
    if (apiZones.some((z) => z.id === PICKUP_ZONE_ID)) return apiZones;
    return [...apiZones, PICKUP_ZONE];
  }, [apiZones]);

  const effectiveOutletId = useMemo(() => {
    if (state.pickupOutletId && outlets.some((o) => o.id === state.pickupOutletId)) {
      return state.pickupOutletId;
    }
    return outlets[0]?.id ?? state.pickupOutletId;
  }, [state.pickupOutletId, outlets]);

  // In API mode, fetch authoritative cart validation (pricing, stock, coupon)
  // from the backend.
  useEffect(() => {
    if (!isApi) return;
    if (state.items.length === 0) {
      setApiState(EMPTY_API_STATE);
      return;
    }
    if (!effectiveOutletId) return;
    let cancelled = false;
    setApiState((prev) => ({ ...prev, loading: true }));

    void (async () => {
      try {
        const zoneId =
          state.deliveryZoneId && state.deliveryZoneId !== PICKUP_ZONE_ID
            ? state.deliveryZoneId
            : undefined;
        const res = await repositories.cart.validate({
          outletId: effectiveOutletId,
          items: state.items.map((i) => ({ sku: i.variantSku, quantity: i.qty })),
          couponCode: state.couponCode,
          deliveryZoneId: zoneId,
        });

        // Best-effort metadata enrichment (names, images, colors, stock cap).
        const productIds = [...new Set(res.items.map((i) => i.productId))];
        const [aggregates, settings] = await Promise.all([
          repositories.products.getBatch(productIds).catch(() => []),
          repositories.settings.getPlatformSettings().catch(() => null),
        ]);
        const maxPerVariant = settings?.maxQtyPerVariantPerOrder ?? 5;
        const metaByVariantId: Record<string, ApiLineMeta> = {};
        const metaBySku: Record<string, ApiLineMeta> = {};
        for (const agg of aggregates) {
          const firstImage = agg.images[0]?.url ?? '';
          for (const variant of agg.variants) {
            const inv = agg.inventory.find(
              (row) => row.variantId === variant.id && row.outletId === res.outletId,
            );
            const available = inv ? Math.max(0, inv.onHand - inv.reserved) : maxPerVariant;
            const meta: ApiLineMeta = {
              productSlug: agg.product.slug,
              productNameBn: agg.product.nameBn,
              colorHex: variant.colorHex,
              imageUrl:
                agg.images.find((img) => img.colorName === variant.colorName)?.url ??
                firstImage,
              maxAllowedQty: Math.max(1, Math.min(available, maxPerVariant)),
            };
            metaByVariantId[variant.id] = meta;
            metaBySku[variant.sku] = meta;
          }
        }
        if (!cancelled) {
          setApiState({
            loading: false,
            data: res,
            error: null,
            metaByVariantId,
            metaBySku,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setApiState((prev) => ({
            ...prev,
            loading: false,
            error: extractErrorMessage(err),
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isApi, state, effectiveOutletId, validationTick]);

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
      setValidationTick((n) => n + 1);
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

  const validation = useMemo<CartValidationResult>(() => {
    void validationTick;

    if (isApi) {
      const { data, error, metaBySku, metaByVariantId } = apiState;
      // If validation failed before any successful pricing response existed
      // (e.g. the very first item is out of stock), still show the bag lines
      // with a clear issue so the shopper can remove or adjust them.
      const lines: ValidatedCartLine[] = data
        ? data.items.map((item) => {
            const meta = metaByVariantId[item.variantId] ?? metaBySku[item.sku];
            return {
              variantSku: item.sku,
              variantId: item.variantId,
              productId: item.productId,
              productSlug: meta?.productSlug ?? '',
              productNameEn: item.productNameEn,
              productNameBn: meta?.productNameBn ?? item.productNameEn,
              colorName: item.color,
              colorHex: meta?.colorHex ?? '#27272A',
              size: item.size,
              imageUrl: meta?.imageUrl ?? '',
              requestedQty: item.quantity,
              maxAllowedQty: Math.max(item.quantity, meta?.maxAllowedQty ?? item.quantity),
              unitPricePoisha: item.unitPricePoisha,
              lineTotalPoisha: item.lineTotalPoisha,
              issue: 'ok',
              issueMessage: null,
            };
          })
        : state.items.map((item) => ({
            variantSku: item.variantSku,
            variantId: '',
            productId: '',
            productSlug: '',
            productNameEn: item.variantSku,
            productNameBn: item.variantSku,
            colorName: '',
            colorHex: '#27272A',
            size: '',
            imageUrl: '',
            requestedQty: item.qty,
            maxAllowedQty: item.qty,
            unitPricePoisha: 0,
            lineTotalPoisha: 0,
            issue: 'out_of_stock' as const,
            issueMessage: error,
          }));
      const couponError =
        error && state.couponCode && /coupon/i.test(error) ? error : null;
      return {
        lines,
        hasIssues: Boolean(error),
        subtotalPoisha: data?.subtotalPoisha ?? 0,
        discountPoisha: data?.discountPoisha ?? 0,
        couponError,
        error: error ?? null,
        vatPoisha: data?.vatPoisha ?? 0,
        deliveryFeePoisha: data?.deliveryFeePoisha ?? 0,
        grandTotalPoisha: data?.grandTotalPoisha ?? 0,
      };
    }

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

    return res;
  }, [isApi, state, validationTick, apiState]);

  const totalUnits = useMemo(
    () => state.items.reduce((sum, item) => sum + item.qty, 0),
    [state.items],
  );

  const isPickup = state.deliveryZoneId === PICKUP_ZONE_ID;

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        totalUnits,
        couponCode: state.couponCode,
        deliveryZoneId: state.deliveryZoneId,
        pickupOutletId: effectiveOutletId,
        drawerOpen,
        validation,
        lastRemoved,
        outlets,
        deliveryZones,
        isPickup,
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
