/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OrderChannel, OrderFulfillmentStatus } from '../../../shared/types/domain';
import {
  buildOrderListQuery,
  buildOutletScopeQuery,
  buildProductListQuery,
} from './httpQueryBuilders';

describe('httpQueryBuilders', () => {
  it('forwards every supported ProductFilterParams field and omits defaults', () => {
    const qs = buildProductListQuery({
      categorySlug: 'panjabi',
      color: 'Navy',
      size: 'L',
      inStockOnly: true,
      discountedOnly: true,
      minPricePoisha: 150000,
      maxPricePoisha: 450000,
      sort: 'price_asc',
      query: '  jamdani  ',
      page: 2,
      pageSize: 12,
    });
    const parsed = new URLSearchParams(qs);
    assert.equal(parsed.get('category'), 'panjabi');
    assert.equal(parsed.get('color'), 'Navy');
    assert.equal(parsed.get('size'), 'L');
    assert.equal(parsed.get('inStockOnly'), 'true');
    assert.equal(parsed.get('discountedOnly'), 'true');
    assert.equal(parsed.get('minPricePoisha'), '150000');
    assert.equal(parsed.get('maxPricePoisha'), '450000');
    assert.equal(parsed.get('sort'), 'price_asc');
    assert.equal(parsed.get('q'), 'jamdani');
    assert.equal(parsed.get('page'), '2');
    assert.equal(parsed.get('pageSize'), '12');

    assert.equal(buildProductListQuery({ categorySlug: 'all', color: 'all', size: 'all' }), '');
  });

  it('forwards fulfillmentStatus, channel, query, and omits ALL outletId on orders', () => {
    const qs = buildOrderListQuery({
      outletId: 'out-dhn',
      fulfillmentStatus: OrderFulfillmentStatus.Confirmed,
      channel: OrderChannel.Whatsapp,
      query: ' 01711 ',
    });
    const parsed = new URLSearchParams(qs);
    assert.equal(parsed.get('outletId'), 'out-dhn');
    assert.equal(parsed.get('fulfillmentStatus'), 'confirmed');
    assert.equal(parsed.get('channel'), 'whatsapp');
    assert.equal(parsed.get('q'), '01711');

    assert.equal(buildOrderListQuery({ outletId: 'ALL' }), '');
  });

  it('builds outlet scope query omitting ALL and empty values', () => {
    assert.equal(buildOutletScopeQuery('out-ctg'), '?outletId=out-ctg');
    assert.equal(buildOutletScopeQuery('ALL'), '');
    assert.equal(buildOutletScopeQuery(undefined), '');
  });
});
