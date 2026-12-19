import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Calendar as CalIcon } from 'lucide-react';
import { api, formatDate } from '../lib/api';

export function CalendarPage() {
  const [currentMonth, setCurrentMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');
  const [selectedBooking, setSelectedBooking] = useState<any>(null);

  const startISO = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).toISOString();
  const endISO = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0, 23, 59, 59).toISOString();

  const { data, isLoading } = useQuery({
    queryKey: ['calendar', startISO, endISO, selectedSectionId],
    queryFn: async () => {
      const { data } = await api.get('/bookings/calendar', {
        params: { start: startISO, end: endISO, sectionId: selectedSectionId || undefined },
      });
      return data;
    },
  });

  const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
  const firstWeekday = currentMonth.getDay();

  const prevMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  const nextMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));

  const bookingsOnDay = (day: number) => {
    if (!data?.bookings) return [];
    const target = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
    target.setHours(12, 0, 0, 0);
    return data.bookings.filter((b: any) => {
      const s = new Date(b.startDateTime);
      const e = new Date(b.endDateTime);
      s.setHours(0, 0, 0, 0);
      e.setHours(23, 59, 59, 999);
      return target >= s && target <= e;
    });
  };

  const selectedSectionObj = data?.sections?.find((s: any) => s.id === selectedSectionId);

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="bg-white rounded-xl border border-[#E5E0D5] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button onClick={prevMonth} className="p-2 rounded-lg border border-[#E5E0D5] hover:bg-[#FAF8F5]">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h2 className="font-serif-brand text-xl font-bold text-[#064E3B] min-w-[180px] text-center">
            {currentMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
          </h2>
          <button onClick={nextMonth} className="p-2 rounded-lg border border-[#E5E0D5] hover:bg-[#FAF8F5]">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedSectionId}
            onChange={(e) => setSelectedSectionId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-[#FAF8F5]"
          >
            <option value="">All Venue Sections</option>
            {data?.sections?.map((s: any) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          <div className="flex rounded-lg border border-[#E5E0D5] overflow-hidden">
            <button
              onClick={() => setViewMode('month')}
              className={`px-3 py-1.5 text-xs font-semibold ${viewMode === 'month' ? 'bg-[#064E3B] text-white' : 'bg-white text-stone-600'}`}
            >
              Month Grid
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-semibold ${viewMode === 'list' ? 'bg-[#064E3B] text-white' : 'bg-white text-stone-600'}`}
            >
              Event List
            </button>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-emerald-500" /> Available</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-rose-600" /> Confirmed Booking</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-amber-400" /> Tentative / Awaiting Advance</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-stone-400" /> Maintenance / Blocked</span>
        <span className="ml-auto text-stone-600">
          Rooms Available: <strong>{data?.roomsSummary?.available ?? 0}/{data?.roomsSummary?.total ?? 10}</strong> •
          Flats Available: <strong>{data?.flatsSummary?.available ?? 0}/{data?.flatsSummary?.total ?? 4}</strong>
        </span>
      </div>

      {selectedSectionObj?.isUnderMaintenance && (
        <div className="p-3 rounded-lg bg-stone-200 text-stone-800 text-sm font-medium">
          Notice: <strong>{selectedSectionObj.name}</strong> is currently marked Under Maintenance ({selectedSectionObj.maintenanceNote || 'Scheduled upkeep'}).
        </div>
      )}

      {isLoading ? (
        <div className="p-8 text-center text-stone-500">Loading calendar...</div>
      ) : viewMode === 'month' ? (
        <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden shadow-sm">
          <div className="grid grid-cols-7 bg-[#064E3B] text-white text-xs font-semibold text-center py-2.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[#E5E0D5]">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <div key={`empty-${i}`} className="min-h-[100px] bg-stone-50/60" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const items = bookingsOnDay(day);
              return (
                <div key={day} className="min-h-[100px] p-1.5 bg-white hover:bg-[#FAF8F5]/60">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-stone-700">{day}</span>
                    {items.length === 0 && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500" title="Available" />
                    )}
                  </div>
                  <div className="space-y-1">
                    {items.map((b: any) => (
                      <button
                        key={b.id}
                        onClick={() => setSelectedBooking(b)}
                        className={`w-full text-left px-1.5 py-1 rounded text-[10px] font-semibold truncate ${
                          b.colorCode === 'RED'
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {b.eventName} ({b.sectionName.split(' ')[0]})
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-[#E5E0D5] divide-y divide-[#E5E0D5]">
          {data?.bookings?.length ? (
            data.bookings.map((b: any) => (
              <div key={b.id} className="p-4 flex items-center justify-between hover:bg-[#FAF8F5]">
                <div>
                  <p className="font-semibold text-sm text-stone-900">{b.eventName} — {b.bookingNumber}</p>
                  <p className="text-xs text-stone-500">{b.sectionName} • {b.customerName} ({b.customerMobile})</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-[#064E3B]">{formatDate(b.startDateTime)}</p>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">{b.status}</span>
                </div>
              </div>
            ))
          ) : (
            <div className="p-8 text-center text-stone-400 flex flex-col items-center gap-2">
              <CalIcon className="w-6 h-6" />
              <span>No bookings in this month.</span>
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-[#E5E0D5] shadow-xl space-y-3">
            <h3 className="font-serif-brand text-lg font-bold text-[#064E3B]">{selectedBooking.eventName}</h3>
            <p className="text-xs text-stone-500">Booking: <strong>{selectedBooking.bookingNumber}</strong> • Status: <strong>{selectedBooking.status}</strong></p>
            <div className="bg-[#FAF8F5] p-3 rounded-lg text-sm space-y-1">
              <p><strong>Customer:</strong> {selectedBooking.customerName} ({selectedBooking.customerMobile})</p>
              <p><strong>Section:</strong> {selectedBooking.sectionName}</p>
              <p><strong>Package:</strong> {selectedBooking.packageName || 'Custom'}</p>
              <p><strong>Date:</strong> {formatDate(selectedBooking.startDateTime)} to {formatDate(selectedBooking.endDateTime)}</p>
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSelectedBooking(null)}
                className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
