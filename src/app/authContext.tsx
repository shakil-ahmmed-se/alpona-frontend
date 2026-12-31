/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  can,
  type Permission,
} from '../features/auth-rbac/permissions';
import { UnauthorizedError, mockDbStore } from '../services/mockDb';
import { repositories } from '../services/repositories';
import { Role, type AuthContext } from '../shared/types/domain';

interface AuthContextValue {
  session: AuthContext | null;
  loading: boolean;
  activeOutletId: string;
  setActiveOutletId: (outletId: string) => void;
  login: (email: string, password: string) => Promise<AuthContext>;
  register: (name: string, email: string, password: string, phone?: string) => Promise<AuthContext>;
  loginWithOtp: (phone: string, code: string) => Promise<AuthContext>;
  loginWithGoogleCode: (code: string) => Promise<AuthContext>;
  loginWithFacebookCode: (code: string) => Promise<AuthContext>;
  logout: () => Promise<void>;
  simulateTokenExpiry: () => void;
  handleApiError: (err: unknown) => string;
}

const AuthReactContext = createContext<AuthContextValue | null>(null);

function resolveInitialOutlet(session: AuthContext | null): string {
  if (!session) return 'out-dhn';
  if (session.user.role === Role.Admin) return 'ALL';
  return session.user.outletIds[0] ?? 'out-dhn';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeOutletId, setActiveOutletId] = useState<string>('out-dhn');

  useEffect(() => {
    let mounted = true;
    repositories.auth
      .getSession()
      .then((loaded) => {
        if (!mounted) return;
        setSession(loaded);
        setActiveOutletId(resolveInitialOutlet(loaded));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const next = await repositories.auth.login(email, password);
    setSession(next);
    setActiveOutletId(resolveInitialOutlet(next));
    return next;
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string, phone?: string) => {
      const next = await repositories.auth.register(name, email, password, phone);
      setSession(next);
      setActiveOutletId(resolveInitialOutlet(next));
      return next;
    },
    [],
  );

  const loginWithOtp = useCallback(async (phone: string, code: string) => {
    const next = await repositories.auth.verifyOtp(phone, code);
    setSession(next);
    setActiveOutletId(resolveInitialOutlet(next));
    return next;
  }, []);

  const loginWithGoogleCode = useCallback(async (code: string) => {
    const next = await repositories.auth.loginWithGoogleCode(code);
    setSession(next);
    setActiveOutletId(resolveInitialOutlet(next));
    return next;
  }, []);

  const loginWithFacebookCode = useCallback(async (code: string) => {
    const next = await repositories.auth.loginWithFacebookCode(code);
    setSession(next);
    setActiveOutletId(resolveInitialOutlet(next));
    return next;
  }, []);

  const logout = useCallback(async () => {
    await repositories.auth.logout();
    setSession(null);
    setActiveOutletId('out-dhn');
  }, []);

  const simulateTokenExpiry = useCallback(() => {
    if (!session) return;
    const expired: AuthContext = {
      ...session,
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    };
    mockDbStore.saveSession(expired);
    setSession(expired);
  }, [session]);

  const handleApiError = useCallback(
    (err: unknown): string => {
      if (err instanceof UnauthorizedError) {
        void logout();
        return 'Your session expired (401). Please sign in again.';
      }
      if (err instanceof Error) return err.message;
      return 'An unexpected error occurred.';
    },
    [logout],
  );

  return (
    <AuthReactContext.Provider
      value={{
        session,
        loading,
        activeOutletId,
        setActiveOutletId,
        login,
        register,
        loginWithOtp,
        loginWithGoogleCode,
        loginWithFacebookCode,
        logout,
        simulateTokenExpiry,
        handleApiError,
      }}
    >
      {children}
    </AuthReactContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthReactContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useCan(permission: Permission, outletId?: string): boolean {
  const { session } = useAuth();
  return can(session?.user, permission, outletId ? { outletId } : undefined);
}

export function Can({
  permission,
  outletId,
  fallback = null,
  children,
}: {
  permission: Permission;
  outletId?: string;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const allowed = useCan(permission, outletId);
  return allowed ? <>{children}</> : <>{fallback}</>;
}
