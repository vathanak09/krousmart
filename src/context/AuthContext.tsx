import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { JwtPayload, Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

interface AuthContextValue {
  user: User | null;
  authSession: Session | null;
  claims: JwtPayload | null;
  authLoading: boolean;
  isRecoveryMode: boolean;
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
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [claims, setClaims] = useState<JwtPayload | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(Boolean(supabase));
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(false);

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
  };

  const isAuthenticated = Boolean(user && authSession);
  const canAccessApp = isAuthenticated;

  return (
    <AuthContext.Provider
      value={{
        user,
        authSession,
        claims,
        authLoading,
        isRecoveryMode,
        isAuthenticated,
        canAccessApp,
        signInWithPassword,
        signUpWithEmail,
        sendPasswordReset,
        updatePassword,
        signOut,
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
