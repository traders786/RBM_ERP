import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Plus, Search, User } from 'lucide-react';
import { api, formatDate, formatINR } from '../lib/api';

export function CustomersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    mobile: '',
    alternateMobile: '',
    email: '',
    address: '',
    idProofType: 'Aadhaar',
    idProofNumber: '',
    notes: '',
  });
  const [followupNote, setFollowupNote] = useState('');
  const [followupDate, setFollowupDate] = useState('');
  const [err, setErr] = useState('');

  const { data: customers = [] } = useQuery({
    queryKey: ['customers', search],
    queryFn: async () => (await api.get('/customers', { params: { search: search || undefined } })).data,
  });

  const { data: profile } = useQuery({
    queryKey: ['customer-profile', selectedId],
    enabled: !!selectedId,
    queryFn: async () => (await api.get(`/customers/${selectedId}`)).data,
  });

  const createMut = useMutation({
    mutationFn: async () => (await api.post('/customers', form)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      setShowForm(false);
      setForm({ fullName: '', mobile: '', alternateMobile: '', email: '', address: '', idProofType: 'Aadhaar', idProofNumber: '', notes: '' });
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Failed to register customer'),
  });

  const followupMut = useMutation({
    mutationFn: async () =>
      (await api.post(`/customers/${selectedId}/followups`, { followupDate, notes: followupNote })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-profile', selectedId] });
      setFollowupNote('');
      setFollowupDate('');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
          <input
            placeholder="Search by name, mobile, or customer code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-white"
          />
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> Register Customer
        </button>
      </div>

      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="bg-white rounded-xl border border-[#E5E0D5] p-5 grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <input required placeholder="Full Name *" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <input required placeholder="Mobile Number *" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <input placeholder="Alternate Mobile" value={form.alternateMobile} onChange={(e) => setForm({ ...form, alternateMobile: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <input placeholder="Address (Dhanbad, etc.)" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <input placeholder="ID Proof Number" value={form.idProofNumber} onChange={(e) => setForm({ ...form, idProofNumber: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-[#E5E0D5] text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold">Save Customer</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5E0D5] overflow-hidden shadow-sm">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Bookings</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D5]">
              {customers.map((c: any) => (
                <tr key={c.id} className="hover:bg-[#FAF8F5]/60">
                  <td className="px-4 py-3 font-semibold text-[#064E3B]">{c.customerCode}</td>
                  <td className="px-4 py-3 font-medium">{c.fullName}</td>
                  <td className="px-4 py-3">{c.mobile}</td>
                  <td className="px-4 py-3">{c._count?.bookings ?? 0} bookings • {c._count?.quotations ?? 0} quotes</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => setSelectedId(c.id)} className="px-3 py-1 rounded bg-[#FAF8F5] border border-[#E5E0D5] text-xs font-semibold hover:border-[#064E3B]">
                      View
                    </button>
                  </td>
                </tr>
              ))}
              {customers.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-stone-400">No customers registered yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Profile Panel */}
        <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 shadow-sm">
          {profile ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between border-b border-[#E5E0D5] pb-3">
                <div>
                  <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">{profile.fullName}</h3>
                  <p className="text-xs text-stone-500">{profile.customerCode} • {profile.mobile}</p>
                </div>
                <a
                  href={`https://wa.me/${profile.mobile.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-lg bg-emerald-50 text-emerald-700"
                  title="WhatsApp"
                >
                  <MessageCircle className="w-4 h-4" />
                </a>
              </div>

              <div className="text-xs space-y-1 text-stone-600">
                <p><strong>Address:</strong> {profile.address || '—'}</p>
                <p><strong>Bookings:</strong> {profile.bookings?.length || 0}</p>
                <p><strong>Total Payments:</strong> {profile.payments?.length || 0}</p>
              </div>

              {profile.bookings?.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold uppercase text-stone-500">Booking History</p>
                  {profile.bookings.map((b: any) => (
                    <div key={b.id} className="p-2 rounded bg-[#FAF8F5] border border-[#E5E0D5] text-xs flex justify-between">
                      <span>{b.bookingNumber} ({formatDate(b.eventStartDate)})</span>
                      <span className="font-semibold">{formatINR(b.totalAmount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-[#E5E0D5] space-y-2">
                <p className="text-xs font-bold uppercase text-stone-500">Add Follow-up</p>
                <input type="date" value={followupDate} onChange={(e) => setFollowupDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs" />
                <input placeholder="Follow-up notes..." value={followupNote} onChange={(e) => setFollowupNote(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#E5E0D5] text-xs" />
                <button
                  onClick={() => followupMut.mutate()}
                  disabled={!followupDate || !followupNote}
                  className="w-full py-1.5 rounded bg-[#064E3B] text-white text-xs font-semibold disabled:opacity-50"
                >
                  Schedule Follow-up
                </button>
                {profile.followups?.map((f: any) => (
                  <div key={f.id} className="p-2 rounded bg-amber-50/60 border border-amber-200 text-[11px]">
                    <strong>{formatDate(f.followupDate)}:</strong> {f.notes}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-16 text-center text-stone-400 flex flex-col items-center gap-2">
              <User className="w-7 h-7" />
              <span className="text-sm">Select a customer to view full CRM profile</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
