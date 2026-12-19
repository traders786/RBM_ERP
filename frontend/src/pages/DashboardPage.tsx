import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  IndianRupee,
  BedDouble,
  TrendingUp,
  Users,
  Clock,
  ArrowRight,
  Building2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import { api, formatDate, formatINR } from '../lib/api';

export function DashboardPage() {
  const [filter, setFilter] = useState<'today' | 'week' | 'month' | 'year' | 'custom'>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const getDateRange = () => {
    const now = new Date();
    if (filter === 'today') {
      const d = now.toISOString().slice(0, 10);
      return { startDate: d, endDate: d };
    }
    if (filter === 'week') {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay());
      return { startDate: start.toISOString().slice(0, 10), endDate: now.toISOString().slice(0, 10) };
    }
    if (filter === 'year') {
      return {
        startDate: `${now.getFullYear()}-01-01`,
        endDate: `${now.getFullYear()}-12-31`,
      };
    }
    if (filter === 'custom' && customStart && customEnd) {
      return { startDate: customStart, endDate: customEnd };
    }
    return {};
  };

  const range = getDateRange();

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-summary', filter, customStart, customEnd],
    queryFn: async () => {
      const { data } = await api.get('/dashboard/summary', { params: range });
      return data;
    },
  });

  if (isLoading) {
    return <div className="p-8 text-center text-stone-500">Loading RBM Wedding Palace dashboard...</div>;
  }

  const kpis = data?.kpis || {};

  const cards = [
    { label: 'Total Bookings', value: kpis.totalBookings ?? 0, sub: `${kpis.conversionRate ?? 0}% conversion`, icon: CalendarCheck, accent: 'text-[#064E3B] bg-emerald-50' },
    { label: 'Monthly Revenue', value: formatINR(kpis.monthlyRevenue), sub: `Total: ${formatINR(kpis.totalRevenue)}`, icon: IndianRupee, accent: 'text-[#B45309] bg-amber-50' },
    { label: 'Outstanding Balance', value: formatINR(kpis.outstandingPayments), sub: `Advance: ${formatINR(kpis.advanceCollections)}`, icon: TrendingUp, accent: 'text-rose-700 bg-rose-50' },
    { label: 'Rooms & 2BHK Flats', value: `${kpis.availableRooms ?? 0}/${kpis.totalRooms ?? 10} R • ${kpis.availableFlats ?? 0}/${kpis.totalFlats ?? 4} F`, sub: 'Middle Rooms & Upper Flats', icon: BedDouble, accent: 'text-[#064E3B] bg-emerald-50' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-brand text-2xl font-bold text-[#064E3B]">
            Executive Overview
          </h2>
          <p className="text-sm text-stone-500">
            Real-time bookings, collections, and venue availability at RBM Wedding Palace, Dhanbad.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['today', 'week', 'month', 'year', 'custom'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border transition ${
                filter === f
                  ? 'bg-[#064E3B] text-white border-[#064E3B]'
                  : 'bg-white text-stone-700 border-[#E5E0D5] hover:border-[#064E3B]'
              }`}
            >
              {f === 'week' ? 'This Week' : f === 'month' ? 'This Month' : f === 'year' ? 'This Year' : f}
            </button>
          ))}
          {filter === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2 py-1 rounded border border-[#E5E0D5] text-xs bg-white"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2 py-1 rounded border border-[#E5E0D5] text-xs bg-white"
              />
            </div>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="bg-white rounded-xl border border-[#E5E0D5] p-5 shadow-sm flex items-start justify-between"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">{c.label}</p>
                <p className="text-xl font-bold text-stone-900 mt-1">{c.value}</p>
                <p className="text-xs text-stone-500 mt-1">{c.sub}</p>
              </div>
              <div className={`p-2.5 rounded-lg ${c.accent}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Link to="/quotations" className="bg-[#064E3B] text-white rounded-xl p-4 flex items-center justify-between hover:bg-[#047857] transition">
          <span className="text-sm font-semibold">New Quotation</span>
          <ArrowRight className="w-4 h-4 text-[#D4AF37]" />
        </Link>
        <Link to="/calendar" className="bg-white border border-[#E5E0D5] text-[#064E3B] rounded-xl p-4 flex items-center justify-between hover:border-[#064E3B] transition">
          <span className="text-sm font-semibold">Check Availability</span>
          <Building2 className="w-4 h-4 text-[#B45309]" />
        </Link>
        <Link to="/customers" className="bg-white border border-[#E5E0D5] text-[#064E3B] rounded-xl p-4 flex items-center justify-between hover:border-[#064E3B] transition">
          <span className="text-sm font-semibold">Customers ({kpis.customersCount ?? 0})</span>
          <Users className="w-4 h-4 text-[#B45309]" />
        </Link>
        <Link to="/payments" className="bg-white border border-[#E5E0D5] text-[#064E3B] rounded-xl p-4 flex items-center justify-between hover:border-[#064E3B] transition">
          <span className="text-sm font-semibold">Record Payment</span>
          <IndianRupee className="w-4 h-4 text-[#B45309]" />
        </Link>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 shadow-sm">
          <h3 className="font-serif-brand text-base font-semibold text-[#064E3B] mb-4">
            Monthly Revenue Collection
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.charts?.monthlyRevenueTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D5" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(val: any) => formatINR(val)} />
                <Area type="monotone" dataKey="revenue" stroke="#064E3B" fill="#064E3B" fillOpacity={0.15} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 shadow-sm">
          <h3 className="font-serif-brand text-base font-semibold text-[#064E3B] mb-4">
            Package-Wise Sales
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.charts?.packageSales || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D5" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(val: any) => formatINR(val)} />
                <Bar dataKey="revenue" fill="#D4AF37" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Today's & Upcoming Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-serif-brand text-base font-semibold text-[#064E3B]">Today's Events</h3>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#064E3B]">
              {data?.todaysEvents?.length || 0}
            </span>
          </div>
          {data?.todaysEvents?.length ? (
            <div className="space-y-3">
              {data.todaysEvents.map((ev: any) => (
                <div key={ev.id} className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5E0D5] flex justify-between items-center">
                  <div>
                    <p className="font-semibold text-sm text-stone-900">{ev.eventName}</p>
                    <p className="text-xs text-stone-500">{ev.customer?.fullName} • {ev.package?.name || 'Custom'}</p>
                  </div>
                  <span className="text-xs font-semibold text-[#064E3B]">{ev.startTime} – {ev.endTime}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone-400 py-6 text-center">No events scheduled for today.</p>
          )}
        </div>

        <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-serif-brand text-base font-semibold text-[#064E3B]">Upcoming Events</h3>
            <Clock className="w-4 h-4 text-[#B45309]" />
          </div>
          {data?.upcomingEvents?.length ? (
            <div className="space-y-2.5">
              {data.upcomingEvents.map((ev: any) => (
                <div key={ev.id} className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5E0D5] flex justify-between items-center">
                  <div>
                    <p className="font-semibold text-sm text-stone-900">{ev.eventName} ({ev.bookingNumber})</p>
                    <p className="text-xs text-stone-500">{ev.customer?.fullName} • {ev.customer?.mobile}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-[#064E3B]">{formatDate(ev.eventStartDate)}</p>
                    <p className="text-[11px] text-stone-500">{ev.status}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone-400 py-6 text-center">No upcoming events yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
