import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Menu, User as UserIcon } from 'lucide-react';
import { NAVIGATION_ITEMS, ALL_ROLES } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types/database';

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

export function Header({ onOpenMobileMenu }: HeaderProps) {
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

  const displayName = profile?.full_name?.trim() || profile?.email || 'Layout Preview';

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
    <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
      {/* Left: Mobile menu toggle + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <Link
            to="/"
            className="hidden sm:inline text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0 transition-colors"
          >
            DTC CMS
          </Link>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="font-semibold text-slate-900 truncate">{currentNav.label}</span>
        </nav>
      </div>

      {/* Right: Optional preview role switcher (only when Supabase is unconfigured), notifications link, account menu */}
      <div className="flex items-center gap-3 shrink-0">
        {isLayoutPreview && (
          <div className="hidden md:flex items-center gap-2 pr-3 border-r border-slate-200">
            <label htmlFor="preview-role-select" className="text-xs text-slate-500 whitespace-nowrap">
              Preview role
            </label>
            <select
              id="preview-role-select"
              value={previewRole}
              onChange={(e) => setPreviewRole(e.target.value as UserRole)}
              className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
          className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
        >
          <Bell className="w-4 h-4" />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex items-center gap-2.5 pl-2 pr-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <div className="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center shrink-0">
              <UserIcon className="w-3.5 h-3.5" />
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <div className="text-xs font-medium text-slate-900 max-w-[140px] truncate">
                {displayName}
              </div>
              <div className="text-[11px] text-slate-500 whitespace-nowrap">
                {effectiveRole ?? 'Unassigned'}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-40"
            >
              <div className="px-3.5 py-2 border-b border-slate-100">
                <div className="text-xs font-semibold text-slate-900 truncate">{displayName}</div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                  {profile?.email || 'No active Supabase session'}
                </div>
                <div className="text-[11px] text-blue-700 font-medium mt-1">
                  Role: {effectiveRole ?? 'Unassigned'}
                </div>
              </div>
              {isLayoutPreview && (
                <div className="px-3.5 py-2 border-b border-slate-100 md:hidden">
                  <label htmlFor="mobile-preview-role" className="block text-[11px] text-slate-500 mb-1">
                    Preview role
                  </label>
                  <select
                    id="mobile-preview-role"
                    value={previewRole}
                    onChange={(e) => setPreviewRole(e.target.value as UserRole)}
                    className="w-full text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2 py-1"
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
                className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-red-700 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isLayoutPreview ? 'Exit Preview & Return to Sign In' : 'Sign Out'}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
