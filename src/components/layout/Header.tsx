import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Menu, Search, User as UserIcon } from 'lucide-react';
import { NAVIGATION_ITEMS, ALL_ROLES } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { DEMO_ROLE_ACCOUNTS } from '../../data/demoData';
import type { UserRole } from '../../types/database';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  onOpenQuickJump: () => void;
}

export function Header({ onOpenMobileMenu, onOpenQuickJump }: HeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    profile,
    effectiveRole,
    isLayoutPreview,
    previewRole,
    setPreviewRole,
    signOut,
    exitLayoutPreview,
  } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const currentNav =
    NAVIGATION_ITEMS.find((item) =>
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path)
    ) ?? NAVIGATION_ITEMS[0];

  const demoAccount = isLayoutPreview ? DEMO_ROLE_ACCOUNTS[previewRole] : null;
  const displayName =
    profile?.full_name?.trim() || profile?.email || demoAccount?.fullName || 'Layout Preview';
  const displayEmail = profile?.email || demoAccount?.email || 'No active Supabase session';

  const handleSignOut = async () => {
    setMenuOpen(false);
    if (isLayoutPreview) {
      exitLayoutPreview();
    } else {
      await signOut();
    }
    navigate('/login');
  };

  return (
    <header className="h-[72px] bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 lg:px-7 flex items-center justify-between gap-4 sticky top-0 z-30">
      {/* Left: Mobile toggle + Strong display breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg text-[#0B2B48] hover:bg-slate-100 shrink-0 transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2.5 min-w-0">
          <Link
            to="/"
            className="hidden sm:inline font-display font-bold text-xs tracking-wider text-[#938B7D] hover:text-[#0B2B48] whitespace-nowrap shrink-0 transition-colors"
          >
            DTC CMS
          </Link>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="font-display text-base font-bold text-[#0B2B48] tracking-tight truncate">
            {currentNav.label}
          </span>
        </nav>
      </div>

      {/* Right: Quick Jump trigger, optional preview role switcher, notifications, profile menu */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onOpenQuickJump}
          aria-label="Quick jump to module"
          className="hidden md:flex items-center gap-2.5 pl-3 pr-2.5 py-1.5 rounded-lg border border-slate-200 bg-[#F4F6F8] text-xs text-slate-500 hover:border-[#0B2B48]/30 hover:text-[#0B2B48] transition-all duration-150"
        >
          <Search className="w-3.5 h-3.5 text-[#938B7D]" />
          <span className="whitespace-nowrap">Quick jump...</span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[#756E62]">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenQuickJump}
          aria-label="Search modules"
          className="md:hidden p-2 rounded-lg text-[#0B2B48]/70 hover:text-[#0B2B48] hover:bg-slate-100 transition-colors shrink-0"
        >
          <Search className="w-4 h-4" />
        </button>

        {isLayoutPreview && (
          <div className="hidden sm:flex items-center gap-2 pr-3 border-r border-slate-200">
            <label htmlFor="preview-role-select" className="text-xs text-[#756E62] whitespace-nowrap">
              Preview role
            </label>
            <select
              id="preview-role-select"
              value={previewRole}
              onChange={(e) => setPreviewRole(e.target.value as UserRole)}
              className="text-xs font-semibold text-[#0B2B48] bg-[#F4F6F8] border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-[#D92014]"
            >
              {ALL_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          type="button"
          onClick={() => navigate('/')}
          title="View notifications on dashboard"
          aria-label="View notifications"
          className="p-2 rounded-lg text-[#0B2B48]/70 hover:text-[#D92014] hover:bg-[#FEF2F1] transition-colors shrink-0"
        >
          <Bell className="w-4 h-4" />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors active:scale-[0.98]"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <div className="w-8 h-8 rounded-full bg-[#0B2B48] text-white flex items-center justify-center shrink-0">
              <UserIcon className="w-4 h-4" />
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <div className="text-xs font-semibold text-[#0B2B48] max-w-[140px] truncate">
                {displayName}
              </div>
              <div className="text-[11px] font-medium text-[#756E62] whitespace-nowrap">
                {effectiveRole ?? 'Unassigned'}
              </div>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-40 animate-scale-in"
            >
              <div className="px-3.5 py-2.5 border-b border-slate-100">
                <div className="text-xs font-display font-bold text-[#0B2B48] truncate">
                  {displayName}
                </div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                  {displayEmail}
                </div>
                <div className="text-[11px] text-[#D92014] font-semibold mt-1">
                  Role: {effectiveRole ?? 'Unassigned'}
                </div>
              </div>
              {isLayoutPreview && (
                <div className="px-3.5 py-2 border-b border-slate-100 sm:hidden">
                  <label htmlFor="mobile-preview-role" className="block text-[11px] text-slate-500 mb-1">
                    Preview role
                  </label>
                  <select
                    id="mobile-preview-role"
                    value={previewRole}
                    onChange={(e) => setPreviewRole(e.target.value as UserRole)}
                    className="w-full text-xs font-semibold text-[#0B2B48] bg-slate-50 border border-slate-200 rounded-md px-2 py-1"
                  >
                    {ALL_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B2B48] hover:bg-[#FEF2F1] hover:text-[#D92014] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isLayoutPreview ? 'Exit Preview & Sign In' : 'Sign Out'}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
