/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  AuthRepository,
  CustomerRepository,
  InventoryRepository,
  OrderRepository,
  ProductRepository,
  SettingsRepository,
  WishlistRepository,
} from './interfaces';
import {
  HttpAuthRepository,
  HttpCustomerRepository,
  HttpInventoryRepository,
  HttpOrderRepository,
  HttpProductRepository,
  HttpSettingsRepository,
  HttpWishlistRepository,
} from './http/httpRepositories';
import {
  MockAuthRepository,
  MockCustomerRepository,
  MockInventoryRepository,
  MockOrderRepository,
  MockProductRepository,
  MockSettingsRepository,
  MockWishlistRepository,
} from './mock/mockRepositories';

export interface RepositoryRegistry {
  readonly dataSource: 'mock' | 'api';
  readonly auth: AuthRepository;
  readonly products: ProductRepository;
  readonly orders: OrderRepository;
  readonly inventory: InventoryRepository;
  readonly customers: CustomerRepository;
  readonly settings: SettingsRepository;
  readonly wishlist: WishlistRepository;
}

const rawSource =
  typeof import.meta !== 'undefined'
    ? (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_DATA_SOURCE
    : undefined;

const dataSource: 'mock' | 'api' = rawSource === 'api' ? 'api' : 'mock';

export const repositories: RepositoryRegistry =
  dataSource === 'api'
    ? {
        dataSource: 'api',
        auth: new HttpAuthRepository(),
        products: new HttpProductRepository(),
        orders: new HttpOrderRepository(),
        inventory: new HttpInventoryRepository(),
        customers: new HttpCustomerRepository(),
        settings: new HttpSettingsRepository(),
        wishlist: new HttpWishlistRepository(),
      }
    : {
        dataSource: 'mock',
        auth: new MockAuthRepository(),
        products: new MockProductRepository(),
        orders: new MockOrderRepository(),
        inventory: new MockInventoryRepository(),
        customers: new MockCustomerRepository(),
        settings: new MockSettingsRepository(),
        wishlist: new MockWishlistRepository(),
      };
