/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasSocialTemplateVariables,
  resolveSocialTemplate,
  SOCIAL_TEMPLATE_VARIABLE_LABELS,
  SOCIAL_TEMPLATE_VARIABLES,
} from './socialTemplateVariables';

test('resolveSocialTemplate personalizes customer, agent and store placeholders', () => {
  const result = resolveSocialTemplate(
    'Hi {{customerName}}, this is {{agentName}} from {{storeName}}. How can we help?',
    { customerName: '  Nusrat Jahan  ', agentName: 'Sales Associate', storeName: 'Alpona' },
  );
  assert.equal(
    result,
    'Hi Nusrat Jahan, this is Sales Associate from Alpona. How can we help?',
  );
  assert.equal(hasSocialTemplateVariables(result), false);
});

test('resolveSocialTemplate is case-insensitive and tolerates spaces or snake_case aliases', () => {
  const result = resolveSocialTemplate(
    'Hello {{ customer_name }}, {{AGENT}} here at {{ Store_Name }}.',
    { customerName: 'Rafiq', agentName: 'Farhan', storeName: 'Alpona' },
  );
  assert.equal(result, 'Hello Rafiq, Farhan here at Alpona.');
});

test('resolveSocialTemplate falls back sensibly for empty values and keeps unknown tokens', () => {
  const result = resolveSocialTemplate(
    'Hi {{customerName}}, {{agentName}} from {{storeName}}. Ref {{orderNumber}}.',
    { customerName: '   ', agentName: null, storeName: undefined },
  );
  assert.equal(result, 'Hi there, Alpona team from Alpona. Ref {{orderNumber}}.');
  assert.equal(hasSocialTemplateVariables(result), true);
  assert.equal(
    resolveSocialTemplate('No placeholders here', { customerName: 'Rafiq' }),
    'No placeholders here',
  );
});

test('template variable labels cover every supported placeholder', () => {
  assert.deepEqual(
    SOCIAL_TEMPLATE_VARIABLES.map((key) => SOCIAL_TEMPLATE_VARIABLE_LABELS[key]),
    ['{{customerName}}', '{{agentName}}', '{{storeName}}'],
  );
});
