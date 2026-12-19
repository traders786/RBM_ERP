import React, { createContext, useContext, useState } from 'react';
import { api } from '../lib/api';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  fullName: string;
  phone?: string;
  roleCode: 'SUPER_ADMIN' | 'ADMIN' | 'RECEPTIONIST';
  roleName?: string;
  permissions: string[];
}

interface AuthContextType {
  user: AuthUser | null;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
  isRole: (...roles: AuthUser['roleCode'][]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('rbm_user');
    return saved ? JSON.parse(saved) : null;
  });

  const login = async (identifier: string, password: string) => {
    const { data } = await api.post('/auth/login', { identifier, password });
    localStorage.setItem('rbm_access_token', data.accessToken);
    localStorage.setItem('rbm_refresh_token', data.refreshToken);
    localStorage.setItem('rbm_user', JSON.stringify(data.user));
    setUser(data.user);
  };

  const logout = async () => {
    try {
      const refreshToken = localStorage.getItem('rbm_refresh_token');
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // ignore
    } finally {
      localStorage.removeItem('rbm_access_token');
      localStorage.removeItem('rbm_refresh_token');
      localStorage.removeItem('rbm_user');
      setUser(null);
    }
  };

  const hasPermission = (perm: string) => {
    if (!user) return false;
    if (user.roleCode === 'SUPER_ADMIN') return true;
    return user.permissions.includes(perm);
  };

  const isRole = (...roles: AuthUser['roleCode'][]) => {
    if (!user) return false;
    return roles.includes(user.roleCode);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, hasPermission, isRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
