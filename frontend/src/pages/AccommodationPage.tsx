import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BedDouble, Building, LogIn, LogOut, Wrench } from 'lucide-react';
import { api, formatINR } from '../lib/api';

export function AccommodationPage() {
  const qc = useQueryClient();
  const [allocBookingId, setAllocBookingId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const { data: rooms = [] } = useQuery({ queryKey: ['rooms'], queryFn: async () => (await api.get('/accommodation/rooms')).data });
  const { data: flats = [] } = useQuery({ queryKey: ['flats'], queryFn: async () => (await api.get('/accommodation/flats')).data });
  const { data: bookings = [] } = useQuery({ queryKey: ['bookings'], queryFn: async () => (await api.get('/bookings')).data });

  const allocateRoomMut = useMutation({
    mutationFn: async (roomId: string) =>
      (await api.post('/accommodation/rooms/allocate', { roomId, bookingId: allocBookingId, guestName, guestPhone })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      setMsg('Room allocated successfully');
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Allocation failed'),
  });

  const allocateFlatMut = useMutation({
    mutationFn: async (flatId: string) =>
      (await api.post('/accommodation/flats/allocate', { flatId, bookingId: allocBookingId, guestName, guestPhone })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['flats'] });
      setMsg('2BHK Flat allocated successfully');
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Flat allocation failed'),
  });

  const actionMut = useMutation({
    mutationFn: async ({ url, method = 'post', data }: { url: string; method?: 'post' | 'patch'; data?: any }) =>
      (await api[method](url, data)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.invalidateQueries({ queryKey: ['flats'] });
    },
  });

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[#064E3B] text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      {/* Allocation Bar */}
      <div className="bg-white rounded-xl border border-[#E5E0D5] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select value={allocBookingId} onChange={(e) => setAllocBookingId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-[#FAF8F5]">
          <option value="">-- Select Booking for Allocation --</option>
          {bookings.map((b: any) => (
            <option key={b.id} value={b.id}>{b.bookingNumber} • {b.customer?.fullName}</option>
          ))}
        </select>
        <input placeholder="Guest Name" value={guestName} onChange={(e) => setGuestName(e.target.value)} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
        <input placeholder="Guest Phone" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
      </div>

      {/* Middle-Floor Rooms */}
      <div className="space-y-3">
        <h3 className="font-serif-brand text-xl font-bold text-[#064E3B] flex items-center gap-2">
          <BedDouble className="w-5 h-5 text-[#B45309]" /> Middle-Floor Guest Rooms (5 Included per Package)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {rooms.map((r: any) => {
            const activeAlloc = r.allocations?.[0];
            return (
              <div key={r.id} className="bg-white rounded-xl border border-[#E5E0D5] p-4 space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#064E3B]">Room {r.roomNumber}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    r.status === 'AVAILABLE' ? 'bg-emerald-100 text-emerald-800' :
                    r.status === 'OCCUPIED' ? 'bg-rose-100 text-rose-800' :
                    r.status === 'RESERVED' ? 'bg-amber-100 text-amber-800' : 'bg-stone-200 text-stone-700'
                  }`}>{r.status}</span>
                </div>
                <p className="text-xs text-stone-500">{r.roomType} • {formatINR(r.baseRate)}</p>
                {activeAlloc && (
                  <p className="text-[11px] bg-[#FAF8F5] p-2 rounded border border-[#E5E0D5]">
                    {activeAlloc.booking?.bookingNumber} • {activeAlloc.guestName || 'Guest'}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {r.status === 'AVAILABLE' && (
                    <button
                      disabled={!allocBookingId}
                      onClick={() => allocateRoomMut.mutate(r.id)}
                      className="flex-1 py-1 rounded bg-[#064E3B] text-white text-xs font-semibold disabled:opacity-40"
                    >
                      Allocate
                    </button>
                  )}
                  {r.status === 'RESERVED' && activeAlloc && (
                    <button
                      onClick={() => actionMut.mutate({ url: `/accommodation/rooms/allocations/${activeAlloc.id}/checkin` })}
                      className="flex-1 py-1 rounded bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                    >
                      <LogIn className="w-3 h-3" /> Check-In
                    </button>
                  )}
                  {r.status === 'OCCUPIED' && activeAlloc && (
                    <button
                      onClick={() => actionMut.mutate({ url: `/accommodation/rooms/allocations/${activeAlloc.id}/checkout` })}
                      className="flex-1 py-1 rounded bg-amber-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                    >
                      <LogOut className="w-3 h-3" /> Check-Out
                    </button>
                  )}
                  <button
                    onClick={() =>
                      actionMut.mutate({
                        url: `/accommodation/rooms/${r.id}/status`,
                        method: 'patch',
                        data: { status: r.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE' },
                      })
                    }
                    className="p-1.5 rounded border border-[#E5E0D5] text-stone-600"
                    title="Toggle Maintenance"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Upper-Floor 2BHK Flats */}
      <div className="space-y-3">
        <h3 className="font-serif-brand text-xl font-bold text-[#064E3B] flex items-center gap-2">
          <Building className="w-5 h-5 text-[#B45309]" /> Upper-Floor 2BHK Flats (Separately Chargeable @ ₹6,000/flat)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {flats.map((f: any) => {
            const activeAlloc = f.allocations?.[0];
            return (
              <div key={f.id} className="bg-white rounded-xl border border-[#E5E0D5] p-4 space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#064E3B]">{f.flatNumber}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    f.status === 'AVAILABLE' ? 'bg-emerald-100 text-emerald-800' :
                    f.status === 'OCCUPIED' ? 'bg-rose-100 text-rose-800' :
                    f.status === 'RESERVED' ? 'bg-amber-100 text-amber-800' : 'bg-stone-200 text-stone-700'
                  }`}>{f.status}</span>
                </div>
                <p className="text-xs text-stone-500">{f.config} • {formatINR(f.flatRate)} / flat</p>
                {activeAlloc && (
                  <p className="text-[11px] bg-[#FAF8F5] p-2 rounded border border-[#E5E0D5]">
                    {activeAlloc.booking?.bookingNumber} • {activeAlloc.guestName || 'Family'}
                  </p>
                )}
                <div className="flex gap-1.5 pt-1">
                  {f.status === 'AVAILABLE' && (
                    <button
                      disabled={!allocBookingId}
                      onClick={() => allocateFlatMut.mutate(f.id)}
                      className="flex-1 py-1.5 rounded bg-[#064E3B] text-white text-xs font-semibold disabled:opacity-40"
                    >
                      Allocate Flat
                    </button>
                  )}
                  {f.status === 'RESERVED' && activeAlloc && (
                    <button
                      onClick={() => actionMut.mutate({ url: `/accommodation/flats/allocations/${activeAlloc.id}/checkin` })}
                      className="flex-1 py-1.5 rounded bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Check-In
                    </button>
                  )}
                  {f.status === 'OCCUPIED' && activeAlloc && (
                    <button
                      onClick={() => actionMut.mutate({ url: `/accommodation/flats/allocations/${activeAlloc.id}/checkout` })}
                      className="flex-1 py-1.5 rounded bg-amber-700 text-white text-xs font-semibold"
                    >
                      Check-Out
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
