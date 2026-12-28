/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  AuthRepository,
  CartRepository,
  ContactRepository,
  CustomerRepository,
  InventoryRepository,
  OrderRepository,
  ProductRepository,
  SettingsRepository,
  SocialInboxRepository,
  WishlistRepository,
} from './interfaces';
import {
  HttpAuthRepository,
  HttpCartRepository,
  HttpContactRepository,
  HttpCustomerRepository,
  HttpInventoryRepository,
  HttpOrderRepository,
  HttpProductRepository,
  HttpSettingsRepository,
  HttpSocialInboxRepository,
  HttpWishlistRepository,
} from './http/httpRepositories';
import {
  MockAuthRepository,
  MockCartRepository,
  MockContactRepository,
  MockCustomerRepository,
  MockInventoryRepository,
  MockOrderRepository,
  MockProductRepository,
  MockSettingsRepository,
  MockSocialInboxRepository,
  MockWishlistRepository,
} from './mock/mockRepositories';

export interface RepositoryRegistry {
  readonly dataSource: 'mock' | 'api';
  readonly auth: AuthRepository;
  readonly cart: CartRepository;
  readonly contact: ContactRepository;
  readonly socialInbox: SocialInboxRepository;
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
        cart: new HttpCartRepository(),
        contact: new HttpContactRepository(),
        socialInbox: new HttpSocialInboxRepository(),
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
        cart: new MockCartRepository(),
        contact: new MockContactRepository(),
        socialInbox: new MockSocialInboxRepository(),
        products: new MockProductRepository(),
        orders: new MockOrderRepository(),
        inventory: new MockInventoryRepository(),
        customers: new MockCustomerRepository(),
        settings: new MockSettingsRepository(),
        wishlist: new MockWishlistRepository(),
      };
