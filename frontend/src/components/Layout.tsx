import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  FileText,
  BookOpenCheck,
  Users,
  IndianRupee,
  BedDouble,
  Package,
  Sparkles,
  Settings,
  LogOut,
  Menu,
  X,
  Crown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const navItems = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Availability Calendar', to: '/calendar', icon: CalendarDays },
  { label: 'Quotation Builder', to: '/quotations', icon: FileText },
  { label: 'Bookings & Events', to: '/bookings', icon: BookOpenCheck },
  { label: 'Customers CRM', to: '/customers', icon: Users },
  { label: 'Payments & Reports', to: '/payments', icon: IndianRupee },
  { label: 'Rooms & 2BHK Flats', to: '/accommodation', icon: BedDouble },
  { label: 'Packages & Catalogue', to: '/packages', icon: Package },
  { label: 'Venue & Operations', to: '/operations', icon: Sparkles },
  { label: 'Admin & RBAC', to: '/admin', icon: Settings, roles: ['SUPER_ADMIN', 'ADMIN'] as const },
];

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const filteredNav = navItems.filter((item) => {
    if (!item.roles) return true;
    return user && (item.roles as readonly string[]).includes(user.roleCode);
  });

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#064E3B] text-stone-100">
      <div className="px-5 py-5 border-b border-emerald-800/70 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37]">
          <Crown className="w-5 h-5" />
        </div>
        <div>
          <div className="font-serif-brand text-base font-bold tracking-wide text-white leading-tight">
            RBM WEDDING PALACE
          </div>
          <div className="text-[11px] text-[#D4AF37] font-medium tracking-wider uppercase">
            Dhanbad • ERP Suite
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {filteredNav.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#D4AF37] text-[#064E3B] shadow-sm font-semibold'
                  : 'text-emerald-100/85 hover:bg-emerald-800/60 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-emerald-800/70 bg-emerald-950/40">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user?.fullName}</p>
            <p className="text-[11px] text-[#D4AF37] font-medium uppercase tracking-wider">
              {user?.roleCode.replace('_', ' ')}
            </p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-900/80 hover:bg-emerald-800 text-emerald-100 border border-emerald-700/60 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF8F5]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen shadow-lg">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 text-white p-1"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5E0D5] px-4 lg:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#E5E0D5] text-stone-700"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-serif-brand text-lg lg:text-xl font-semibold text-[#064E3B]">
                {filteredNav.find((n) => n.to === location.pathname)?.label || 'RBM Wedding Palace'}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#FAF8F5] border border-[#E5E0D5] text-[#064E3B]">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              Dhanbad, Jharkhand
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
