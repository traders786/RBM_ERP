import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function SettingsAdminPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [newUser, setNewUser] = useState({ fullName: '', email: '', username: '', password: '', roleCode: 'RECEPTIONIST' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const { data: users = [] } = useQuery({ queryKey: ['admin-users'], queryFn: async () => (await api.get('/users')).data, enabled: user?.roleCode === 'SUPER_ADMIN' });
  const { data: rolesData } = useQuery({ queryKey: ['roles-perms'], queryFn: async () => (await api.get('/users/roles-permissions')).data, enabled: user?.roleCode === 'SUPER_ADMIN' });
  const { data: settings = [] } = useQuery({ queryKey: ['settings'], queryFn: async () => (await api.get('/dashboard/settings')).data });
  const { data: auditLogs = [] } = useQuery({ queryKey: ['audit-logs'], queryFn: async () => (await api.get('/users/audit-logs')).data, enabled: user?.roleCode === 'SUPER_ADMIN' });

  const createUserMut = useMutation({
    mutationFn: async () => (await api.post('/users', newUser)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setNewUser({ fullName: '', email: '', username: '', password: '', roleCode: 'RECEPTIONIST' });
      setMsg('User created');
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Failed to create user'),
  });

  const updateSettingMut = useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) =>
      (await api.patch(`/dashboard/settings/${key}`, { value })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      setMsg('System setting saved');
    },
  });

  const togglePermMut = useMutation({
    mutationFn: async ({ roleId, permissionId, granted }: { roleId: string; permissionId: string; granted: boolean }) =>
      (await api.patch(`/users/roles/${roleId}/permissions/${permissionId}`, { granted })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['roles-perms'] }),
  });

  return (
    <div className="space-y-8">
      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[#064E3B] text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      {/* System Settings */}
      <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4 shadow-sm">
        <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">System & Financial Settings</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {settings.map((s: any) => (
            <div key={s.key} className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5E0D5] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-[#064E3B]">{s.key}</p>
                <p className="text-[11px] text-stone-500">{s.description}</p>
              </div>
              <input
                defaultValue={s.value}
                onBlur={(e) => {
                  if (e.target.value !== s.value) {
                    updateSettingMut.mutate({ key: s.key, value: e.target.value });
                  }
                }}
                className="w-40 px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white text-right font-semibold"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Super Admin User & RBAC Management */}
      {user?.roleCode === 'SUPER_ADMIN' && (
        <>
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4 shadow-sm">
            <h3 className="font-serif-brand text-lg font-bold text-[#064E3B] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#B45309]" /> User Accounts Management
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createUserMut.mutate();
              }}
              className="grid grid-cols-1 sm:grid-cols-6 gap-2 bg-[#FAF8F5] p-3 rounded-lg border border-[#E5E0D5]"
            >
              <input required placeholder="Full Name" value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} className="px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
              <input required type="email" placeholder="Email" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} className="px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
              <input required placeholder="Username" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
              <input required type="password" placeholder="Password (8+ chars)" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
              <select value={newUser.roleCode} onChange={(e) => setNewUser({ ...newUser, roleCode: e.target.value })} className="px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white">
                <option value="RECEPTIONIST">Receptionist</option>
                <option value="ADMIN">Admin</option>
                <option value="SUPER_ADMIN">Super Admin</option>
              </select>
              <button type="submit" className="px-3 py-1.5 rounded bg-[#064E3B] text-white text-xs font-semibold">Create User</button>
            </form>

            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
                <tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">Email</th><th className="px-4 py-2.5">Role</th><th className="px-4 py-2.5">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-[#E5E0D5]">
                {users.map((u: any) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-medium">{u.fullName}</td>
                    <td className="px-4 py-2.5 text-xs">{u.email}</td>
                    <td className="px-4 py-2.5 text-xs font-semibold text-[#064E3B]">{u.role?.code}</td>
                    <td className="px-4 py-2.5 text-xs">{u.isActive ? 'Active' : 'Disabled'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Role Permission Matrix */}
          {rolesData && (
            <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4 shadow-sm overflow-x-auto">
              <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">Role Permission Matrix</h3>
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF8F5] border-b border-[#E5E0D5]">
                  <tr>
                    <th className="px-3 py-2">Permission</th>
                    {rolesData.roles.map((r: any) => (
                      <th key={r.id} className="px-3 py-2 text-center">{r.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0D5]">
                  {rolesData.permissions.map((perm: any) => (
                    <tr key={perm.id}>
                      <td className="px-3 py-2 font-medium">{perm.code} <span className="text-stone-400">({perm.description})</span></td>
                      {rolesData.roles.map((r: any) => {
                        const rp = r.rolePermissions.find((x: any) => x.permissionId === perm.id);
                        const granted = rp?.granted ?? false;
                        return (
                          <td key={r.id} className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={granted}
                              disabled={r.code === 'SUPER_ADMIN'}
                              onChange={(e) => togglePermMut.mutate({ roleId: r.id, permissionId: perm.id, granted: e.target.checked })}
                              className="accent-[#064E3B]"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Audit Logs */}
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-3 shadow-sm">
            <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">Recent Audit Trail</h3>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#E5E0D5] text-xs">
              {auditLogs.map((a: any) => (
                <div key={a.id} className="py-2 flex justify-between">
                  <span><strong>{a.action}</strong> on {a.entity} by {a.user?.fullName || 'System'}</span>
                  <span className="text-stone-400">{new Date(a.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
