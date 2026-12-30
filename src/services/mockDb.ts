/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createSeedDatabase, type MockDatabase } from '../mocks/seed';
import type { AuthContext } from '../shared/types/domain';

const DB_STORAGE_KEY = 'alpona_mock_db_v1';
const SESSION_STORAGE_KEY = 'alpona_auth_session_v1';

export class UnauthorizedError extends Error {
  readonly statusCode = 401;
  constructor(message = 'Session expired or unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class SimulatedNetworkError extends Error {
  readonly statusCode = 503;
  constructor(message = 'Simulated network error — please retry') {
    super(message);
    this.name = 'SimulatedNetworkError';
  }
}

class MockDatabaseStore {
  private db: MockDatabase | null = null;
  private skipLatencyForTests = false;

  setSkipLatency(skip: boolean): void {
    this.skipLatencyForTests = skip;
  }

  getDb(): MockDatabase {
    if (this.db) return this.db;
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DB_STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as MockDatabase;
          // Databases persisted by older builds predate the contact inbox and
          // the Social Inbox tables.
          if (
            !Array.isArray(parsed.contactMessages) ||
            !Array.isArray(parsed.socialConversations) ||
            !Array.isArray(parsed.socialMessages) ||
            !Array.isArray(parsed.socialNotes) ||
            !Array.isArray(parsed.socialAccounts) ||
            !Array.isArray(parsed.socialTemplates) ||
            !Array.isArray(parsed.reviews) ||
            !Array.isArray(parsed.returnRequests) ||
            !Array.isArray(parsed.newsletterSubscribers) ||
            !Array.isArray(parsed.loyaltyLedger)
          ) {
            const seed = createSeedDatabase();
            if (!Array.isArray(parsed.contactMessages)) {
              parsed.contactMessages = seed.contactMessages;
            }
            if (!Array.isArray(parsed.socialAccounts)) parsed.socialAccounts = seed.socialAccounts;
            if (!Array.isArray(parsed.socialConversations)) {
              parsed.socialConversations = seed.socialConversations;
            }
            if (!Array.isArray(parsed.socialMessages)) parsed.socialMessages = seed.socialMessages;
            if (!Array.isArray(parsed.socialNotes)) parsed.socialNotes = seed.socialNotes;
            if (!Array.isArray(parsed.socialTemplates)) {
              parsed.socialTemplates = seed.socialTemplates;
            }
            if (!Array.isArray(parsed.reviews)) parsed.reviews = seed.reviews;
            if (!Array.isArray(parsed.returnRequests)) {
              parsed.returnRequests = seed.returnRequests;
            }
            if (!Array.isArray(parsed.newsletterSubscribers)) {
              parsed.newsletterSubscribers = seed.newsletterSubscribers;
            }
            if (!Array.isArray(parsed.loyaltyLedger)) parsed.loyaltyLedger = seed.loyaltyLedger;
          }
          this.db = parsed;
          return this.db;
        } catch {
          // Fall through to re-seed if corrupted
        }
      }
    }
    this.db = createSeedDatabase();
    this.persist();
    return this.db;
  }

  persist(): void {
    if (!this.db) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(this.db));
    }
  }

  reset(): MockDatabase {
    this.db = createSeedDatabase();
    this.persist();
    return this.db;
  }

  setSimulationConfig(patch: Partial<MockDatabase['settings']>): void {
    const db = this.getDb();
    db.settings = { ...db.settings, ...patch };
    this.persist();
  }

  async simulateNetwork(allowFailureInjection = true): Promise<void> {
    if (this.skipLatencyForTests) return;
    const db = this.getDb();
    const min = db.settings.mockLatencyMsMin;
    const max = db.settings.mockLatencyMsMax;
    const delay = min + Math.floor(Math.random() * Math.max(1, max - min));
    await new Promise((resolve) => setTimeout(resolve, delay));

    if (allowFailureInjection && db.settings.failureInjectionRate > 0) {
      if (Math.random() < db.settings.failureInjectionRate) {
        throw new SimulatedNetworkError();
      }
    }
  }

  saveSession(session: AuthContext | null): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (!session) {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      } else {
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      }
    }
  }

  loadSession(): AuthContext | null {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      try {
        return JSON.parse(raw) as AuthContext;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export const mockDbStore = new MockDatabaseStore();

export function assertValidSession(auth: AuthContext | null | undefined): AuthContext {
  if (!auth || !auth.token) {
    throw new UnauthorizedError('Authentication required');
  }
  if (Date.parse(auth.expiresAt) <= Date.now()) {
    throw new UnauthorizedError('Session token expired (401)');
  }
  return auth;
}
