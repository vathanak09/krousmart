import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { JwtPayload, Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const OFFLINE_DEMO_KEY = 'krou_smart_offline_demo_v1';

interface AuthContextValue {
  user: User | null;
  authSession: Session | null;
  claims: JwtPayload | null;
  authLoading: boolean;
  isRecoveryMode: boolean;
  isOfflineDemo: boolean;
  isAuthenticated: boolean;
  canAccessApp: boolean;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  enterOfflineDemo: () => void;
  exitOfflineDemo: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [claims, setClaims] = useState<JwtPayload | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(Boolean(supabase));
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(false);
  const [isOfflineDemo, setIsOfflineDemo] = useState<boolean>(() => {
    if (!isSupabaseConfigured) return true;
    try {
      return sessionStorage.getItem(OFFLINE_DEMO_KEY) === '1';
    } catch {
      return false;
    }
  });

  const applyVerifiedSession = useCallback(async (nextSession: Session | null) => {
    if (!supabase || !nextSession) {
      setAuthSession(null);
      setUser(null);
      setClaims(null);
      return;
    }

    try {
      // Cryptographically verify JWT signature & expiration using Supabase Auth getClaims()
      const { data, error } = await supabase.auth.getClaims(nextSession.access_token);
      if (data?.claims && !error) {
        setAuthSession(nextSession);
        setUser(nextSession.user);
        setClaims(data.claims);
        return;
      }

      // Fallback check via getUser() if token verification threw an error
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr || !userData?.user) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        setAuthSession(null);
        setUser(null);
        setClaims(null);
        return;
      }

      setAuthSession(nextSession);
      setUser(userData.user);
      setClaims(null);
    } catch {
      // Keep local session if temporarily offline, otherwise clear cleanly on next auth check
      setAuthSession(nextSession);
      setUser(nextSession.user);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;

    const init = async () => {
      try {
        const {
          data: { session },
        } = await supabase!.auth.getSession();
        if (!active) return;
        await applyVerifiedSession(session);
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
      if (event === 'SIGNED_OUT') {
        setIsRecoveryMode(false);
        setAuthSession(null);
        setUser(null);
        setClaims(null);
        setAuthLoading(false);
        return;
      }
      await applyVerifiedSession(nextSession);
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        setIsOfflineDemo(false);
        try {
          sessionStorage.removeItem(OFFLINE_DEMO_KEY);
        } catch {
          // ignore
        }
      }
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [applyVerifiedSession]);

  const signInWithPassword = async (email: string, password: string) => {
    if (!supabase) throw new Error('មិនទាន់បានកំណត់ Supabase Environment Variables ទេ។');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    await applyVerifiedSession(data.session);
  };

  const signUpWithEmail = async (email: string, password: string) => {
    if (!supabase) throw new Error('មិនទាន់បានកំណត់ Supabase Environment Variables ទេ។');
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    });
    if (error) throw error;
    if (data.session) {
      await applyVerifiedSession(data.session);
      return { needsEmailConfirmation: false };
    }
    return { needsEmailConfirmation: true };
  };

  const sendPasswordReset = async (email: string) => {
    if (!supabase) throw new Error('មិនទាន់បានកំណត់ Supabase Environment Variables ទេ។');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  };

  const updatePassword = async (newPassword: string) => {
    if (!supabase) throw new Error('មិនទាន់បានកំណត់ Supabase Environment Variables ទេ។');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setIsRecoveryMode(false);
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setIsRecoveryMode(false);
    setAuthSession(null);
    setUser(null);
    setClaims(null);
    setIsOfflineDemo(false);
    try {
      sessionStorage.removeItem(OFFLINE_DEMO_KEY);
    } catch {
      // ignore
    }
  };

  const enterOfflineDemo = () => {
    setIsOfflineDemo(true);
    try {
      sessionStorage.setItem(OFFLINE_DEMO_KEY, '1');
    } catch {
      // ignore
    }
  };

  const exitOfflineDemo = () => {
    setIsOfflineDemo(false);
    try {
      sessionStorage.removeItem(OFFLINE_DEMO_KEY);
    } catch {
      // ignore
    }
  };

  const isAuthenticated = Boolean(user && authSession);
  const canAccessApp = isAuthenticated || isOfflineDemo;

  return (
    <AuthContext.Provider
      value={{
        user,
        authSession,
        claims,
        authLoading,
        isRecoveryMode,
        isOfflineDemo,
        isAuthenticated,
        canAccessApp,
        signInWithPassword,
        signUpWithEmail,
        sendPasswordReset,
        updatePassword,
        signOut,
        enterOfflineDemo,
        exitOfflineDemo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
