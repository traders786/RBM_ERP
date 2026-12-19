import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Edit3, Plus, XCircle } from 'lucide-react';
import { api, formatINR } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function PackagesPricingPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const canEditPkg = hasPermission('packages.manage');
  const canEditPricing = hasPermission('pricing.manage');

  const [editingPkg, setEditingPkg] = useState<any>(null);
  const [newItem, setNewItem] = useState({ code: '', serviceName: '', category: 'DECORATION', price: 0, unit: 'per event', description: '' });
  const [showAddCat, setShowAddCat] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const { data: packages = [] } = useQuery({ queryKey: ['packages'], queryFn: async () => (await api.get('/packages')).data });
  const { data: catalogue = [] } = useQuery({ queryKey: ['pricing-all'], queryFn: async () => (await api.get('/pricing?includeInactive=true')).data });

  const updatePkgMut = useMutation({
    mutationFn: async () =>
      (await api.patch(`/packages/${editingPkg.id}`, { basePrice: Number(editingPkg.basePrice), tagline: editingPkg.tagline })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['packages'] });
      setEditingPkg(null);
      setMsg('Package updated');
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Update failed'),
  });

  const addCatMut = useMutation({
    mutationFn: async () => (await api.post('/pricing', newItem)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pricing-all'] });
      setShowAddCat(false);
      setNewItem({ code: '', serviceName: '', category: 'DECORATION', price: 0, unit: 'per event', description: '' });
      setMsg('Pricing catalogue item added');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Failed to add item'),
  });

  const toggleCatMut = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) =>
      (await api.patch(`/pricing/${id}`, { isActive })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pricing-all'] }),
  });

  return (
    <div className="space-y-8">
      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[#064E3B] text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      {/* 3 Wedding Packages */}
      <div>
        <h2 className="font-serif-brand text-2xl font-bold text-[#064E3B] mb-4">Predefined Wedding Packages</h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {packages.map((p: any) => (
            <div key={p.id} className="bg-white rounded-2xl border border-[#E5E0D5] p-6 shadow-sm flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-serif-brand text-xl font-bold text-[#064E3B]">{p.name}</h3>
                    <p className="text-xs text-stone-500">{p.tagline}</p>
                  </div>
                  {canEditPkg && (
                    <button onClick={() => setEditingPkg({ ...p })} className="p-1.5 rounded border border-[#E5E0D5] hover:border-[#064E3B]">
                      <Edit3 className="w-4 h-4 text-[#064E3B]" />
                    </button>
                  )}
                </div>

                <p className="text-2xl font-bold text-[#B45309] mt-3">{formatINR(p.basePrice)}</p>
                <p className="text-xs font-semibold text-emerald-800 mt-1">
                  Includes {p.includedRoomsCount} Guest Rooms • {p.includesUpperHall ? 'Upper Banquet Hall Included' : 'Upper Banquet Hall EXCLUDED'}
                </p>

                <div className="mt-4 space-y-2 text-xs">
                  <p className="font-bold uppercase text-stone-500">Inclusions</p>
                  <ul className="space-y-1">
                    {p.inclusions?.map((i: any) => (
                      <li key={i.id} className="flex items-start gap-1.5 text-stone-700">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" /> {i.title}
                      </li>
                    ))}
                  </ul>
                  <p className="font-bold uppercase text-stone-500 pt-2">Exclusions</p>
                  <ul className="space-y-1">
                    {p.exclusions?.map((e: any) => (
                      <li key={e.id} className="flex items-start gap-1.5 text-stone-500">
                        <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" /> {e.title}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Edit Package Modal */}
      {editingPkg && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">Edit {editingPkg.name}</h3>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">Base Price (₹)</label>
              <input type="number" value={editingPkg.basePrice} onChange={(e) => setEditingPkg({ ...editingPkg, basePrice: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">Tagline</label>
              <input value={editingPkg.tagline || ''} onChange={(e) => setEditingPkg({ ...editingPkg, tagline: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditingPkg(null)} className="px-4 py-2 rounded-lg border border-[#E5E0D5] text-sm">Cancel</button>
              <button onClick={() => updatePkgMut.mutate()} className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold">Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Pricing Catalogue */}
      <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#E5E0D5] flex items-center justify-between">
          <div>
            <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">Central Fixed-Rate Pricing Catalogue</h3>
            <p className="text-xs text-stone-500">All quotations fetch rates from this central catalogue.</p>
          </div>
          {canEditPricing && (
            <button onClick={() => setShowAddCat(!showAddCat)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#064E3B] text-white text-xs font-semibold">
              <Plus className="w-3.5 h-3.5" /> Add Service
            </button>
          )}
        </div>

        {showAddCat && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addCatMut.mutate();
            }}
            className="p-4 bg-[#FAF8F5] border-b border-[#E5E0D5] grid grid-cols-1 sm:grid-cols-5 gap-3"
          >
            <input required placeholder="Code (e.g. CAT-DJ)" value={newItem.code} onChange={(e) => setNewItem({ ...newItem, code: e.target.value })} className="px-3 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
            <input required placeholder="Service Name" value={newItem.serviceName} onChange={(e) => setNewItem({ ...newItem, serviceName: e.target.value })} className="px-3 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
            <input required placeholder="Category" value={newItem.category} onChange={(e) => setNewItem({ ...newItem, category: e.target.value })} className="px-3 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
            <input required type="number" placeholder="Price (₹)" value={newItem.price || ''} onChange={(e) => setNewItem({ ...newItem, price: Number(e.target.value) })} className="px-3 py-1.5 rounded border border-[#E5E0D5] text-xs bg-white" />
            <button type="submit" className="px-3 py-1.5 rounded bg-[#064E3B] text-white text-xs font-semibold">Add Item</button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Service Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-right">Rate</th>
                <th className="px-4 py-3">Status</th>
                {canEditPricing && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D5]">
              {catalogue.map((c: any) => (
                <tr key={c.id} className="hover:bg-[#FAF8F5]/60">
                  <td className="px-4 py-2.5 text-xs font-mono text-stone-500">{c.code}</td>
                  <td className="px-4 py-2.5 font-medium">{c.serviceName}</td>
                  <td className="px-4 py-2.5 text-xs">{c.category}</td>
                  <td className="px-4 py-2.5 text-xs text-stone-500">{c.unit}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-[#064E3B]">{formatINR(c.price)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${c.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-200 text-stone-600'}`}>
                      {c.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  {canEditPricing && (
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => toggleCatMut.mutate({ id: c.id, isActive: !c.isActive })}
                        className="text-xs font-semibold text-[#B45309] hover:underline"
                      >
                        {c.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
