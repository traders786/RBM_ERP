import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, IndianRupee } from 'lucide-react';
import { api, downloadAuthorizedPdf, formatDate, formatINR } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function PaymentsReportsPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [bookingId, setBookingId] = useState('');
  const [amount, setAmount] = useState(0);
  const [paymentType, setPaymentType] = useState('ADVANCE');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [externalRef, setExternalRef] = useState('');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const { data: bookings = [] } = useQuery({
    queryKey: ['bookings'],
    queryFn: async () => (await api.get('/bookings')).data,
  });

  const { data: payments = [] } = useQuery({
    queryKey: ['payments'],
    queryFn: async () => (await api.get('/payments')).data,
  });

  const { data: report } = useQuery({
    queryKey: ['payments-report'],
    enabled: hasPermission('reports.view'),
    queryFn: async () => (await api.get('/payments/reports/summary')).data,
  });

  const recordMut = useMutation({
    mutationFn: async () =>
      (await api.post('/payments', { bookingId, amount, paymentType, paymentMode, externalRef, notes })).data,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['payments-report'] });
      setMsg(`Payment recorded! Receipt ${res.receipt.receiptNumber} issued.`);
      setErr('');
      setAmount(0);
      setExternalRef('');
      setNotes('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Failed to record payment'),
  });

  const selectedBooking = bookings.find((b: any) => b.id === bookingId);

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[#064E3B] text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{err}</div>}

      {/* Report Summary */}
      {report && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-4">
            <p className="text-xs uppercase font-semibold text-stone-500">Collected (Period)</p>
            <p className="text-xl font-bold text-[#064E3B] mt-1">{formatINR(report.totalCollected)}</p>
          </div>
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-4">
            <p className="text-xs uppercase font-semibold text-stone-500">Net Collection</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">{formatINR(report.netCollection)}</p>
          </div>
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-4">
            <p className="text-xs uppercase font-semibold text-stone-500">Total Outstanding</p>
            <p className="text-xl font-bold text-rose-700 mt-1">{formatINR(report.totalOutstanding)}</p>
          </div>
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-4">
            <p className="text-xs uppercase font-semibold text-stone-500">Refunds</p>
            <p className="text-xl font-bold text-[#B45309] mt-1">{formatINR(report.totalRefunded)}</p>
          </div>
        </div>
      )}

      {/* Record Payment Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          recordMut.mutate();
        }}
        className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4"
      >
        <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B] flex items-center gap-2">
          <IndianRupee className="w-5 h-5 text-[#B45309]" /> Record Payment (Immutable Ledger)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <select required value={bookingId} onChange={(e) => setBookingId(e.target.value)} className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-[#FAF8F5]">
            <option value="">-- Select Booking --</option>
            {bookings.map((b: any) => (
              <option key={b.id} value={b.id}>
                {b.bookingNumber} • {b.customer?.fullName} (Bal: {formatINR(b.balanceAmount)})
              </option>
            ))}
          </select>
          <input type="number" step="0.01" min="1" required placeholder="Amount (₹)" value={amount || ''} onChange={(e) => setAmount(Number(e.target.value))} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <select value={paymentType} onChange={(e) => setPaymentType(e.target.value)} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-white">
            <option value="ADVANCE">Advance</option>
            <option value="PARTIAL">Partial Payment</option>
            <option value="FINAL_SETTLEMENT">Final Settlement</option>
            <option value="EXTRA_CHARGE">Extra Charge</option>
            {hasPermission('payments.refund') && <option value="REFUND">Refund</option>}
          </select>
          <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-white">
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="CARD">Card</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input placeholder="Transaction Ref / UTR / Cheque #" value={externalRef} onChange={(e) => setExternalRef(e.target.value)} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <input placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm" />
          <button type="submit" disabled={recordMut.isPending} className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold">
            {recordMut.isPending ? 'Recording...' : 'Record Payment & Issue Receipt'}
          </button>
        </div>
        {selectedBooking && (
          <p className="text-xs text-stone-600">
            Selected: <strong>{selectedBooking.bookingNumber}</strong> • Total: {formatINR(selectedBooking.totalAmount)} • Paid: {formatINR(selectedBooking.paidAmount)} • Balance: <strong className="text-rose-700">{formatINR(selectedBooking.balanceAmount)}</strong>
          </p>
        )}
      </form>

      {/* Immutable Transaction History */}
      <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#E5E0D5]">
          <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">Payment Transaction History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
              <tr>
                <th className="px-4 py-3">Txn Ref / Receipt</th>
                <th className="px-4 py-3">Booking & Customer</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Mode / Type</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Receipt PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D5]">
              {payments.map((p: any) => (
                <tr key={p.id} className="hover:bg-[#FAF8F5]/60">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#064E3B]">{p.transactionRef}</div>
                    <div className="text-xs text-stone-500">{p.receipt?.receiptNumber}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{p.booking?.bookingNumber}</div>
                    <div className="text-xs text-stone-500">{p.customer?.fullName}</div>
                  </td>
                  <td className="px-4 py-3">{formatDate(p.paymentDate)}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded bg-stone-100 text-xs font-medium">{p.paymentMode}</span>{' '}
                    <span className="text-xs text-stone-500">{p.paymentType}</span>
                  </td>
                  <td className={`px-4 py-3 text-right font-bold ${p.isRefund ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {p.isRefund ? '-' : ''}{formatINR(p.amount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {p.receipt && (
                      <button
                        onClick={() => downloadAuthorizedPdf(`/documents/payments/${p.id}/receipt-pdf`, `${p.receipt.receiptNumber}.pdf`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E5E0D5] text-xs font-medium hover:border-[#064E3B]"
                      >
                        <FileDown className="w-3.5 h-3.5" /> Receipt
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {payments.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">No transactions recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
