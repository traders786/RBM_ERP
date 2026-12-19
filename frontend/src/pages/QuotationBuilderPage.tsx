import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileDown, Plus, ArrowRightLeft, XCircle, Building, BedDouble } from 'lucide-react';
import { api, downloadAuthorizedPdf, formatDate, formatINR } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function QuotationBuilderPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const [customerId, setCustomerId] = useState('');
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCust, setNewCust] = useState({ fullName: '', mobile: '', address: 'Dhanbad, Jharkhand' });

  const [packageId, setPackageId] = useState('');
  const [eventName, setEventName] = useState('');
  const [eventType, setEventType] = useState('Wedding');
  const [eventDate, setEventDate] = useState('');
  const [guestCount, setGuestCount] = useState(300);
  const [additionalRooms, setAdditionalRooms] = useState(0);
  const [flatsCount, setFlatsCount] = useState(0);
  const [requireFlats, setRequireFlats] = useState(false);
  const [selectedAddons, setSelectedAddons] = useState<Record<string, number>>({});
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: async () => (await api.get('/customers')).data,
  });

  const { data: packages = [] } = useQuery({
    queryKey: ['packages'],
    queryFn: async () => (await api.get('/packages')).data,
  });

  const { data: catalogue = [] } = useQuery({
    queryKey: ['pricing'],
    queryFn: async () => (await api.get('/pricing')).data,
  });

  const { data: settings = [] } = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get('/dashboard/settings')).data,
  });

  const { data: quotations = [] } = useQuery({
    queryKey: ['quotations'],
    queryFn: async () => (await api.get('/quotations')).data,
  });

  const getSetting = (key: string, fallback: string) =>
    settings.find((s: any) => s.key === key)?.value ?? fallback;

  const flatRate = Number(getSetting('flat_rate', '6000'));
  const additionalRoomRate = Number(getSetting('additional_room_rate', '2500'));
  const gstEnabled = getSetting('gst_enabled', 'true') === 'true';
  const gstPercent = gstEnabled ? Number(getSetting('gst_percent', '18')) : 0;

  const selectedPkg = packages.find((p: any) => p.id === packageId) || packages[0];
  const effectivePkgId = packageId || selectedPkg?.id || '';

  const calculation = useMemo(() => {
    const base = Number(selectedPkg?.basePrice || 0);
    const roomsCharge = additionalRooms * additionalRoomRate;
    const flatsCharge = (requireFlats ? flatsCount : 0) * flatRate;
    let addonsTotal = 0;
    for (const [id, qty] of Object.entries(selectedAddons)) {
      if (qty > 0) {
        const item = catalogue.find((c: any) => c.id === id);
        if (item) addonsTotal += Number(item.price) * qty;
      }
    }
    const subtotal = base + roomsCharge + flatsCharge + addonsTotal;
    const gstAmount = gstPercent > 0 ? (subtotal * gstPercent) / 100 : 0;
    const total = Math.max(0, subtotal + gstAmount - discountAmount);
    return { base, roomsCharge, flatsCharge, addonsTotal, subtotal, gstAmount, total };
  }, [selectedPkg, additionalRooms, additionalRoomRate, requireFlats, flatsCount, flatRate, selectedAddons, catalogue, gstPercent, discountAmount]);

  const createCustomerMut = useMutation({
    mutationFn: async () => (await api.post('/customers', newCust)).data,
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      setCustomerId(created.id);
      setShowNewCustomer(false);
      setNewCust({ fullName: '', mobile: '', address: 'Dhanbad, Jharkhand' });
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Failed to register customer'),
  });

  const createQuotationMut = useMutation({
    mutationFn: async () => {
      const addons = Object.entries(selectedAddons)
        .filter(([, qty]) => qty > 0)
        .map(([pricingCatalogueId, quantity]) => ({ pricingCatalogueId, quantity }));

      return (
        await api.post('/quotations', {
          customerId,
          packageId: effectivePkgId,
          eventName,
          eventType,
          eventDate,
          guestCount,
          additionalRooms,
          flatsCount: requireFlats ? flatsCount : 0,
          addons,
          discountAmount: hasPermission('discounts.approve') ? discountAmount : 0,
          discountReason,
          notes,
        })
      ).data;
    },
    onSuccess: (q) => {
      qc.invalidateQueries({ queryKey: ['quotations'] });
      setMsg(`Quotation ${q.quotationNumber} created successfully!`);
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Failed to create quotation'),
  });

  const convertMut = useMutation({
    mutationFn: async (id: string) => (await api.post(`/quotations/${id}/convert`)).data,
    onSuccess: (booking) => {
      qc.invalidateQueries({ queryKey: ['quotations'] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      setMsg(`Converted to Confirmed Booking ${booking.bookingNumber}!`);
      setErr('');
    },
    onError: (e: any) => setErr(e.response?.data?.message || 'Conversion failed'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    if (!customerId) return setErr('Please select or register a customer');
    if (!effectivePkgId) return setErr('Please select a package');
    if (!eventDate) return setErr('Please select an event date');
    createQuotationMut.mutate();
  };

  return (
    <div className="space-y-8">
      {msg && <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064E3B] text-sm font-medium">{msg}</div>}
      {err && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">{err}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Builder Form */}
        <form onSubmit={handleSubmit} className="xl:col-span-2 space-y-6">
          {/* 1. Customer */}
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">1. Customer Selection</h3>
              <button
                type="button"
                onClick={() => setShowNewCustomer(!showNewCustomer)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> {showNewCustomer ? 'Select Existing' : 'Quick Register Customer'}
              </button>
            </div>

            {showNewCustomer ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAF8F5] p-4 rounded-lg border border-[#E5E0D5]">
                <input
                  placeholder="Full Name *"
                  value={newCust.fullName}
                  onChange={(e) => setNewCust({ ...newCust, fullName: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-white"
                />
                <input
                  placeholder="Mobile Number *"
                  value={newCust.mobile}
                  onChange={(e) => setNewCust({ ...newCust, mobile: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-white"
                />
                <button
                  type="button"
                  onClick={() => createCustomerMut.mutate()}
                  className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-sm font-semibold"
                >
                  Save Customer
                </button>
              </div>
            ) : (
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#E5E0D5] text-sm bg-[#FAF8F5]"
              >
                <option value="">-- Search / Select Customer --</option>
                {customers.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.mobile}) — {c.customerCode}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-600 mb-1">Event Name *</label>
                <input
                  required
                  placeholder="e.g. Sharma–Verma Wedding"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Event Date *</label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Guest Count</label>
                <input
                  type="number"
                  min={1}
                  value={guestCount}
                  onChange={(e) => setGuestCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Event Type</label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm bg-white"
                >
                  <option>Wedding</option>
                  <option>Reception</option>
                  <option>Engagement / Ring Ceremony</option>
                  <option>Tilak / Haldi / Sangeet</option>
                  <option>Corporate / Conference</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Special Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional customer preferences"
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] text-sm"
                />
              </div>
            </div>
          </div>

          {/* 2. Package Selection */}
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4">
            <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">2. Select Wedding Package</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {packages.map((pkg: any) => {
                const active = pkg.id === effectivePkgId;
                return (
                  <div
                    key={pkg.id}
                    onClick={() => setPackageId(pkg.id)}
                    className={`cursor-pointer rounded-xl p-4 border-2 transition ${
                      active ? 'border-[#064E3B] bg-[#FAF8F5]' : 'border-[#E5E0D5] hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-serif-brand font-bold text-[#064E3B]">{pkg.name}</span>
                      {active && <CheckCircle2 className="w-4 h-4 text-[#064E3B]" />}
                    </div>
                    <p className="text-lg font-bold text-[#B45309]">{formatINR(pkg.basePrice)}</p>
                    <p className="text-[11px] text-stone-500 mt-1">{pkg.includedRoomsCount} Guest Rooms Included</p>
                    <div className="mt-2 pt-2 border-t border-[#E5E0D5] text-[11px] flex items-center gap-1">
                      {pkg.includesUpperHall ? (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Upper Banquet Hall Included
                        </span>
                      ) : (
                        <span className="text-rose-700 font-semibold flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> Upper Hall Excluded
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedPkg && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 text-xs">
                <div className="bg-emerald-50/50 border border-emerald-200 rounded-lg p-3">
                  <p className="font-semibold text-[#064E3B] mb-1.5">Included Facilities</p>
                  <ul className="space-y-1 text-stone-700 list-disc pl-4">
                    {selectedPkg.inclusions?.map((inc: any) => <li key={inc.id}>{inc.title}</li>)}
                  </ul>
                </div>
                <div className="bg-rose-50/50 border border-rose-200 rounded-lg p-3">
                  <p className="font-semibold text-rose-800 mb-1.5">Excluded Facilities</p>
                  <ul className="space-y-1 text-stone-700 list-disc pl-4">
                    {selectedPkg.exclusions?.map((exc: any) => <li key={exc.id}>{exc.title}</li>)}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* 3. Accommodation Rules */}
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4">
            <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">3. Accommodation (Rooms & 2BHK Flats)</h3>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#064E3B] flex flex-wrap justify-between gap-2">
              <span><strong>Included accommodation: 5 Rooms</strong> (Automatically included in {selectedPkg?.name || 'package'})</span>
              <span><strong>Additional room charges:</strong> {formatINR(additionalRoomRate)} per room</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg border border-[#E5E0D5] bg-[#FAF8F5]">
                <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 mb-2">
                  <BedDouble className="w-4 h-4 text-[#064E3B]" /> Additional Middle-Floor Rooms
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={additionalRooms}
                  onChange={(e) => setAdditionalRooms(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] bg-white text-sm"
                />
                <p className="text-[11px] text-stone-500 mt-1">
                  Charge: {additionalRooms} × {formatINR(additionalRoomRate)} = <strong>{formatINR(calculation.roomsCharge)}</strong>
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#E5E0D5] bg-[#FAF8F5]">
                <div className="flex items-center justify-between mb-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
                    <Building className="w-4 h-4 text-[#B45309]" /> Upper-Floor 2BHK Flats ({formatINR(flatRate)}/flat)
                  </label>
                  <input
                    type="checkbox"
                    checked={requireFlats}
                    onChange={(e) => {
                      setRequireFlats(e.target.checked);
                      if (e.target.checked && flatsCount === 0) setFlatsCount(1);
                    }}
                    className="w-4 h-4 accent-[#064E3B]"
                  />
                </div>
                <select
                  disabled={!requireFlats}
                  value={requireFlats ? flatsCount : 0}
                  onChange={(e) => setFlatsCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5E0D5] bg-white text-sm disabled:opacity-50"
                >
                  <option value={0}>0 Flats</option>
                  <option value={1}>1 Flat — {formatINR(flatRate)}</option>
                  <option value={2}>2 Flats — {formatINR(flatRate * 2)}</option>
                  <option value={3}>3 Flats — {formatINR(flatRate * 3)}</option>
                  <option value={4}>4 Flats — {formatINR(flatRate * 4)}</option>
                </select>
                <p className="text-[11px] text-stone-500 mt-1">
                  Separately chargeable (never counted in the 5 included rooms).
                </p>
              </div>
            </div>
          </div>

          {/* 4. Central Pricing Catalogue Add-ons */}
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 space-y-4">
            <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">4. Optional Decoration & Catalogue Services</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
              {catalogue
                .filter((item: any) => item.code !== 'CAT-2BHK-FLAT' && item.code !== 'CAT-EXTRA-ROOM')
                .map((item: any) => {
                  const qty = selectedAddons[item.id] || 0;
                  return (
                    <div key={item.id} className="p-3 rounded-lg border border-[#E5E0D5] flex items-center justify-between gap-2 bg-[#FAF8F5]/50">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-stone-900 truncate">{item.serviceName}</p>
                        <p className="text-[11px] text-[#B45309] font-medium">{formatINR(item.price)} / {item.unit}</p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={qty}
                        onChange={(e) =>
                          setSelectedAddons({ ...selectedAddons, [item.id]: Math.max(0, Number(e.target.value)) })
                        }
                        className="w-16 px-2 py-1 rounded border border-[#E5E0D5] text-xs text-center bg-white"
                      />
                    </div>
                  );
                })}
            </div>
          </div>

          <button
            type="submit"
            disabled={createQuotationMut.isPending}
            className="w-full py-3 rounded-xl bg-[#064E3B] hover:bg-[#047857] text-white font-semibold text-sm shadow-sm transition"
          >
            {createQuotationMut.isPending ? 'Generating Quotation...' : 'Save & Generate Quotation'}
          </button>
        </form>

        {/* Live Pricing Summary */}
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-[#E5E0D5] p-5 shadow-sm sticky top-20 space-y-4">
            <h3 className="font-serif-brand text-lg font-bold text-[#064E3B] border-b border-[#E5E0D5] pb-3">
              Live Quotation Breakdown
            </h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-stone-600">Base Package ({selectedPkg?.name})</span>
                <span className="font-semibold">{formatINR(calculation.base)}</span>
              </div>
              <div className="flex justify-between text-xs text-emerald-700">
                <span>Included Accommodation (5 Rooms)</span>
                <span>Included (₹0.00)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">Additional Rooms ({additionalRooms})</span>
                <span className="font-semibold">{formatINR(calculation.roomsCharge)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">Upper 2BHK Flats ({requireFlats ? flatsCount : 0})</span>
                <span className="font-semibold">{formatINR(calculation.flatsCharge)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">Add-on Services & Decor</span>
                <span className="font-semibold">{formatINR(calculation.addonsTotal)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E5E0D5]">
                <span className="font-medium text-stone-700">Subtotal</span>
                <span className="font-semibold">{formatINR(calculation.subtotal)}</span>
              </div>
              {gstEnabled && (
                <div className="flex justify-between">
                  <span className="text-stone-600">GST ({gstPercent}%)</span>
                  <span className="font-semibold">{formatINR(calculation.gstAmount)}</span>
                </div>
              )}

              {hasPermission('discounts.approve') && (
                <div className="pt-2 border-t border-[#E5E0D5] space-y-2">
                  <label className="block text-xs font-semibold text-stone-600">Authorised Discount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-1.5 rounded border border-[#E5E0D5] text-sm"
                  />
                  <input
                    placeholder="Discount approval note"
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                    className="w-full px-3 py-1.5 rounded border border-[#E5E0D5] text-xs"
                  />
                </div>
              )}

              <div className="flex justify-between pt-3 border-t-2 border-[#064E3B] text-base font-bold text-[#064E3B]">
                <span>Final Quotation Total</span>
                <span>{formatINR(calculation.total)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Quotations Table */}
      <div className="bg-white rounded-xl border border-[#E5E0D5] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#E5E0D5]">
          <h3 className="font-serif-brand text-lg font-semibold text-[#064E3B]">Recent Quotations</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAF8F5] text-xs uppercase text-stone-600 border-b border-[#E5E0D5]">
              <tr>
                <th className="px-4 py-3">Quotation #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Event & Date</th>
                <th className="px-4 py-3">Package</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D5]">
              {quotations.map((q: any) => (
                <tr key={q.id} className="hover:bg-[#FAF8F5]/60">
                  <td className="px-4 py-3 font-semibold text-[#064E3B]">{q.quotationNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{q.customer?.fullName}</div>
                    <div className="text-xs text-stone-500">{q.customer?.mobile}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{q.eventName}</div>
                    <div className="text-xs text-stone-500">{formatDate(q.eventDate)}</div>
                  </td>
                  <td className="px-4 py-3">{q.package?.name || 'Custom'}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(q.totalAmount)}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-[#B45309]">
                      {q.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => downloadAuthorizedPdf(`/documents/quotations/${q.id}/pdf`, `${q.quotationNumber}.pdf`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E5E0D5] text-xs font-medium hover:border-[#064E3B]"
                    >
                      <FileDown className="w-3.5 h-3.5" /> PDF
                    </button>
                    {!q.convertedBookingId && (
                      <button
                        onClick={() => convertMut.mutate(q.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#064E3B] text-white text-xs font-medium hover:bg-[#047857]"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" /> Convert to Booking
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {quotations.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-stone-400">
                    No quotations created yet. Use the builder above to create your first quotation.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
