import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, MessageCircle, Search, CheckSquare } from 'lucide-react';
import { api, downloadAuthorizedPdf, formatDate, formatINR } from '../lib/api';

const STATUSES = [
  'ENQUIRY',
  'TENTATIVE',
  'QUOTATION_SENT',
  'AWAITING_ADVANCE',
  'CONFIRMED',
  'PARTIALLY_PAID',
  'FULLY_PAID',
  'EVENT_COMPLETED',
  'CANCELLED',
];

export function BookingsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [extraCharges, setExtraCharges] = useState({ dieselCharges: 0, labourCharges: 0, otherCharges: 0 });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const { data: bookings = [] } = useQuery({
    queryKey: ['bookings', search, statusFilter],
    queryFn: async () =>
      (await api.get('/bookings', { params: { search: search || undefined, status: statusFilter || undefined } })).data,
  });

  const { data: detail } = useQuery({
    queryKey: ['booking-detail', selectedId],
    enabled: !!selectedId,
    queryFn: async () => (await api.get(`/bookings/${selectedId}`)).data,
  });

  const statusMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) =>
      (await api.patch(`/bookings/${id}/status`, { status })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['booking-detail', selectedId] });
      setMsg('Booking status updated');
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Status update failed'),
  });

  const chargesMut = useMutation({
    mutationFn: async () => (await api.post(`/bookings/${selectedId}/charges`, extraCharges)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['booking-detail', selectedId] });
      setExtraCharges({ dieselCharges: 0, labourCharges: 0, otherCharges: 0 });
      setMsg('Extra charges added to booking ledger');
    },
  });

  const toggleChecklistMut = useMutation({
    mutationFn: async ({ id, isCompleted }: { id: string; isCompleted: boolean }) =>
      (await api.patch(`/operations/checklists/${id}`, { isCompleted, completedBy: 'Staff' })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['booking-detail', selectedId] }),
  });

  const whatsappMut = useMutation({
    mutationFn: async (b: any) =>
      (
        await api.post('/dashboard/whatsapp/send', {
          recipient: b.customer.mobile,
          templateName: 'booking_confirmation',
          variables: [b.customer.fullName, b.bookingNumber, formatDate(b.eventStartDate)],
          previewText: `Namaste ${b.customer.fullName}, your booking ${b.bookingNumber} at RBM Wedding Palace Dhanbad is ${b.status}.`,
        })
      ).data,
    onSuccess: () => setMsg('WhatsApp confirmation logged & dispatched!'),
  });

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[#064E3B] text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      <div className="bg-white rounded-xl border border-[#E5E0D5] p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
          <input
            placeholder="Search booking #, event name, customer, mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-[#FAF8F5]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-[#FAF8F5]"
        >
          <option value="">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
              <tr>
                <th className="px-4 py-3">Booking ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Event & Dates</th>
                <th className="px-4 py-3">Package</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D5]">
              {bookings.map((b: any) => (
                <tr key={b.id} className="hover:bg-[#FAF8F5]/60">
                  <td className="px-4 py-3 font-semibold text-[#064E3B]">{b.bookingNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{b.customer?.fullName}</div>
                    <div className="text-xs text-stone-500">{b.customer?.mobile}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{b.eventName}</div>
                    <div className="text-xs text-stone-500">{formatDate(b.eventStartDate)}</div>
                  </td>
                  <td className="px-4 py-3">{b.package?.name || 'Custom'}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(b.totalAmount)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-rose-700">{formatINR(b.balanceAmount)}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-[#064E3B]">
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => setSelectedId(b.id)}
                      className="px-2.5 py-1 rounded bg-[#064E3B] text-white text-xs font-medium"
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
              {bookings.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-stone-400">
                    No bookings found. Convert a quotation or create a booking to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Booking Detail Modal */}
      {selectedId && detail && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 border border-[#E5E0D5] shadow-xl space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E5E0D5] pb-3">
              <div>
                <h3 className="font-serif-brand text-xl font-bold text-[#064E3B]">
                  {detail.eventName} ({detail.bookingNumber})
                </h3>
                <p className="text-xs text-stone-500">
                  {detail.customer?.fullName} • {detail.customer?.mobile} • {formatDate(detail.eventStartDate)}
                </p>
              </div>
              <button onClick={() => setSelectedId(null)} className="text-sm font-semibold text-stone-500 hover:text-stone-900">
                Close ✕
              </button>
            </div>

            {/* Documents & Status */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={detail.status}
                onChange={(e) => statusMut.mutate({ id: detail.id, status: e.target.value })}
                className="px-3 py-1.5 rounded-lg border border-[#E5E0D5] text-xs font-semibold bg-[#FAF8F5]"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <button
                onClick={() => downloadAuthorizedPdf(`/documents/bookings/${detail.id}/agreement-pdf`, `Agreement-${detail.bookingNumber}.pdf`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E0D5] text-xs font-semibold hover:border-[#064E3B]"
              >
                <FileDown className="w-3.5 h-3.5" /> Booking Agreement PDF
              </button>
              <button
                onClick={() => downloadAuthorizedPdf(`/documents/bookings/${detail.id}/invoice-pdf`, `Invoice-${detail.bookingNumber}.pdf`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E0D5] text-xs font-semibold hover:border-[#064E3B]"
              >
                <FileDown className="w-3.5 h-3.5" /> Final Invoice PDF
              </button>
              <button
                onClick={() => whatsappMut.mutate(detail)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" /> Send WhatsApp
              </button>
            </div>

            {/* Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF8F5] p-4 rounded-xl border border-[#E5E0D5] text-xs">
              <div><span className="text-stone-500">Total Amount</span><p className="text-sm font-bold text-[#064E3B]">{formatINR(detail.totalAmount)}</p></div>
              <div><span className="text-stone-500">Paid</span><p className="text-sm font-bold text-emerald-700">{formatINR(detail.paidAmount)}</p></div>
              <div><span className="text-stone-500">Balance</span><p className="text-sm font-bold text-rose-700">{formatINR(detail.balanceAmount)}</p></div>
              <div><span className="text-stone-500">Accommodation</span><p className="font-semibold">{detail.includedRooms} Incl + {detail.additionalRooms} Extra • {detail.flatsCount} Flats</p></div>
            </div>

            {/* Add Diesel / Labour / Other Charges */}
            <div className="border border-[#E5E0D5] rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600">Add Operational Charges (Diesel / Labour / Other)</h4>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">Diesel (₹)</label>
                  <input type="number" min={0} value={extraCharges.dieselCharges} onChange={(e) => setExtraCharges({ ...extraCharges, dieselCharges: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-[#E5E0D5] text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">Labour (₹)</label>
                  <input type="number" min={0} value={extraCharges.labourCharges} onChange={(e) => setExtraCharges({ ...extraCharges, labourCharges: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-[#E5E0D5] text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">Other (₹)</label>
                  <input type="number" min={0} value={extraCharges.otherCharges} onChange={(e) => setExtraCharges({ ...extraCharges, otherCharges: Number(e.target.value) })} className="w-full px-2.5 py-1.5 rounded border border-[#E5E0D5] text-sm" />
                </div>
              </div>
              <button onClick={() => chargesMut.mutate()} className="px-3 py-1.5 rounded-lg bg-[#064E3B] text-white text-xs font-semibold">
                Update Charges
              </button>
            </div>

            {/* Event Operations Checklist */}
            {detail.events?.[0]?.checklists?.length > 0 && (
              <div className="border border-[#E5E0D5] rounded-xl p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-[#064E3B]" /> Event Operations Checklist
                </h4>
                <div className="space-y-1.5">
                  {detail.events[0].checklists.map((c: any) => (
                    <label key={c.id} className="flex items-center gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={c.isCompleted}
                        onChange={(e) => toggleChecklistMut.mutate({ id: c.id, isCompleted: e.target.checked })}
                        className="accent-[#064E3B]"
                      />
                      <span className="px-1.5 py-0.5 rounded bg-stone-100 text-[10px] font-semibold">{c.phase.replace('_', ' ')}</span>
                      <span className={c.isCompleted ? 'line-through text-stone-400' : 'text-stone-800'}>{c.taskName}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
