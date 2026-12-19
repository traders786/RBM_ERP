import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, formatINR } from '../lib/api';

type Tab = 'venue' | 'decorations' | 'food' | 'staff' | 'inventory' | 'whatsapp';

export function OperationsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('venue');
  const [newDecor, setNewDecor] = useState({ name: '', category: 'Stage Decoration', price: 0, description: '', imageUrl: '' });
  const [newStaff, setNewStaff] = useState({ fullName: '', role: '', phone: '', dailyWage: 0 });
  const [newInv, setNewInv] = useState({ name: '', category: 'Chairs', totalQty: 0 });

  const { data: sections = [] } = useQuery({ queryKey: ['venue-sections'], queryFn: async () => (await api.get('/venue/sections')).data });
  const { data: decorations = [] } = useQuery({ queryKey: ['decorations'], queryFn: async () => (await api.get('/operations/decorations')).data });
  const { data: foodCats = [] } = useQuery({ queryKey: ['food-cats'], queryFn: async () => (await api.get('/operations/food/categories')).data });
  const { data: staff = [] } = useQuery({ queryKey: ['staff'], queryFn: async () => (await api.get('/operations/staff')).data });
  const { data: inventory = [] } = useQuery({ queryKey: ['inventory'], queryFn: async () => (await api.get('/operations/inventory')).data });
  const { data: waLogs = [] } = useQuery({ queryKey: ['wa-logs'], queryFn: async () => (await api.get('/dashboard/whatsapp/logs')).data });

  const toggleMaintMut = useMutation({
    mutationFn: async ({ id, isUnderMaintenance }: { id: string; isUnderMaintenance: boolean }) =>
      (await api.patch(`/venue/sections/${id}`, { isUnderMaintenance })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['venue-sections'] }),
  });

  const addDecorMut = useMutation({
    mutationFn: async () => (await api.post('/operations/decorations', newDecor)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['decorations'] });
      setNewDecor({ name: '', category: 'Stage Decoration', price: 0, description: '', imageUrl: '' });
    },
  });

  const addStaffMut = useMutation({
    mutationFn: async () => (await api.post('/operations/staff', newStaff)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['staff'] });
      setNewStaff({ fullName: '', role: '', phone: '', dailyWage: 0 });
    },
  });

  const addInvMut = useMutation({
    mutationFn: async () => (await api.post('/operations/inventory', newInv)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory'] });
      setNewInv({ name: '', category: 'Chairs', totalQty: 0 });
    },
  });

  const tabs: { id: Tab; label: string }[] = [
    { id: 'venue', label: '5 Venue Sections' },
    { id: 'decorations', label: 'Decorations' },
    { id: 'food', label: 'Food & Menu' },
    { id: 'staff', label: 'Staff & Labour' },
    { id: 'inventory', label: 'Inventory' },
    { id: 'whatsapp', label: 'WhatsApp Logs' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition ${
              tab === t.id ? 'bg-[#064E3B] text-white border-[#064E3B]' : 'bg-white text-stone-700 border-[#E5E0D5]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'venue' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sections.map((s: any) => (
            <div key={s.id} className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-2 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">{s.name}</h3>
                  <p className="text-xs text-[#B45309] font-semibold">{s.floor} • Capacity: {s.capacity}</p>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.isUnderMaintenance ? 'bg-stone-200 text-stone-700' : 'bg-emerald-100 text-emerald-800'}`}>
                  {s.isUnderMaintenance ? 'MAINTENANCE' : 'ACTIVE'}
                </span>
              </div>
              <p className="text-xs text-stone-600">{s.description}</p>
              <button
                onClick={() => toggleMaintMut.mutate({ id: s.id, isUnderMaintenance: !s.isUnderMaintenance })}
                className="text-xs font-semibold text-[#064E3B] hover:underline pt-1"
              >
                {s.isUnderMaintenance ? 'Mark Available' : 'Mark Under Maintenance'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'decorations' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addDecorMut.mutate();
            }}
            className="bg-white rounded-xl border border-[#E5E0D5] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
          >
            <input required placeholder="Decoration Name" value={newDecor.name} onChange={(e) => setNewDecor({ ...newDecor, name: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <select value={newDecor.category} onChange={(e) => setNewDecor({ ...newDecor, category: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-white">
              {['Stage Decoration', 'Flower Decoration', 'Entrance Decoration', 'Pandal Decoration', 'Ceiling Decoration', 'Lighting', 'VIP Seating', 'Canopy', 'Passage Decoration', 'Selfie Point', 'Outdoor Decoration'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <input required type="number" placeholder="Price (₹)" value={newDecor.price || ''} onChange={(e) => setNewDecor({ ...newDecor, price: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold">Add Decoration</button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {decorations.map((d: any) => (
              <div key={d.id} className="bg-white rounded-xl border border-[#E5E0D5] p-4 space-y-1.5">
                <p className="text-[11px] font-semibold text-[#B45309] uppercase">{d.category}</p>
                <h4 className="font-semibold text-[#064E3B]">{d.name}</h4>
                <p className="text-xs text-stone-500">{d.description}</p>
                <p className="text-sm font-bold text-stone-900 pt-1">{formatINR(d.price)} / {d.unit}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'food' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {foodCats.map((cat: any) => (
            <div key={cat.id} className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-3">
              <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">{cat.name}</h3>
              <p className="text-xs text-stone-500">{cat.description}</p>
              <div className="space-y-2">
                {cat.items?.map((item: any) => (
                  <div key={item.id} className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#E5E0D5] flex justify-between text-xs">
                    <span className="font-medium">{item.name} ({item.isVeg ? 'Veg' : 'Non-Veg'})</span>
                    <span className="font-semibold text-[#064E3B]">{formatINR(item.pricePerPlate)}/plate</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'staff' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addStaffMut.mutate();
            }}
            className="bg-white rounded-xl border border-[#E5E0D5] p-4 grid grid-cols-1 sm:grid-cols-5 gap-3"
          >
            <input required placeholder="Full Name" value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <input required placeholder="Role (e.g. Supervisor)" value={newStaff.role} onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <input required placeholder="Phone" value={newStaff.phone} onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <input required type="number" placeholder="Daily Wage (₹)" value={newStaff.dailyWage || ''} onChange={(e) => setNewStaff({ ...newStaff, dailyWage: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold">Add Staff</button>
          </form>

          <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
                <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3 text-right">Daily Wage</th></tr>
              </thead>
              <tbody className="divide-y divide-[#E5E0D5]">
                {staff.map((s: any) => (
                  <tr key={s.id}><td className="px-4 py-2.5 font-semibold text-[#064E3B]">{s.staffCode}</td><td className="px-4 py-2.5">{s.fullName}</td><td className="px-4 py-2.5">{s.role}</td><td className="px-4 py-2.5">{s.phone}</td><td className="px-4 py-2.5 text-right">{formatINR(s.dailyWage)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addInvMut.mutate();
            }}
            className="bg-white rounded-xl border border-[#E5E0D5] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
          >
            <input required placeholder="Asset Name" value={newInv.name} onChange={(e) => setNewInv({ ...newInv, name: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <input required placeholder="Category" value={newInv.category} onChange={(e) => setNewInv({ ...newInv, category: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <input required type="number" placeholder="Total Qty" value={newInv.totalQty || ''} onChange={(e) => setNewInv({ ...newInv, totalQty: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold">Add Asset</button>
          </form>

          <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
                <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Asset</th><th className="px-4 py-3">Category</th><th className="px-4 py-3 text-right">Available / Total</th></tr>
              </thead>
              <tbody className="divide-y divide-[#E5E0D5]">
                {inventory.map((i: any) => (
                  <tr key={i.id}><td className="px-4 py-2.5 font-semibold text-[#064E3B]">{i.itemCode}</td><td className="px-4 py-2.5">{i.name}</td><td className="px-4 py-2.5">{i.category}</td><td className="px-4 py-2.5 text-right font-semibold">{i.availableQty} / {i.totalQty}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'whatsapp' && (
        <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E0D5]">
            <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">WhatsApp Cloud API Dispatch Log</h3>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
              <tr><th className="px-4 py-3">Recipient</th><th className="px-4 py-3">Template</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Time</th></tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D5]">
              {waLogs.map((w: any) => (
                <tr key={w.id}><td className="px-4 py-2.5">{w.recipient}</td><td className="px-4 py-2.5">{w.templateName}</td><td className="px-4 py-2.5 font-semibold">{w.status}</td><td className="px-4 py-2.5 text-xs text-stone-500">{new Date(w.createdAt).toLocaleString()}</td></tr>
              ))}
              {waLogs.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-stone-400">No WhatsApp messages dispatched yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
