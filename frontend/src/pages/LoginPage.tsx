import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crown, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(identifier, password);
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (email: string, pwd: string) => {
    setIdentifier(email);
    setPassword(pwd);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-[#E5E0D5] overflow-hidden">
        <div className="bg-[#064E3B] px-8 py-8 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#D4AF37] mb-3">
            <Crown className="w-7 h-7" />
          </div>
          <h1 className="font-serif-brand text-2xl font-bold text-white tracking-wide">
            RBM WEDDING PALACE
          </h1>
          <p className="text-xs text-[#D4AF37] uppercase tracking-widest mt-1 font-medium">
            Dhanbad, Jharkhand • Management ERP
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-600 mb-1.5">
              Email or Username
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="superadmin@rbmpalace.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#E5E0D5] bg-[#FAF8F5]/50 text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-600 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
              <input
                type={showPwd ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-[#E5E0D5] bg-[#FAF8F5]/50 text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                className="absolute right-3 top-2.5 text-stone-400 hover:text-stone-600"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[#064E3B] hover:bg-[#047857] text-white font-semibold text-sm transition disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Sign In to ERP'}
          </button>

          <div className="pt-4 border-t border-[#E5E0D5]">
            <p className="text-[11px] text-stone-500 uppercase tracking-wider font-semibold mb-2 text-center">
              Development Seed Accounts (Click to fill)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('superadmin@rbmpalace.com', 'RbmSuper@2026!')}
                className="px-2 py-1.5 rounded border border-[#E5E0D5] hover:border-[#064E3B] text-[11px] font-medium text-stone-700 bg-[#FAF8F5]"
              >
                Super Admin
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@rbmpalace.com', 'RbmAdmin@2026!')}
                className="px-2 py-1.5 rounded border border-[#E5E0D5] hover:border-[#064E3B] text-[11px] font-medium text-stone-700 bg-[#FAF8F5]"
              >
                Admin
              </button>
              <button
                type="button"
                onClick={() => fillDemo('reception@rbmpalace.com', 'RbmReception@2026!')}
                className="px-2 py-1.5 rounded border border-[#E5E0D5] hover:border-[#064E3B] text-[11px] font-medium text-stone-700 bg-[#FAF8F5]"
              >
                Receptionist
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
