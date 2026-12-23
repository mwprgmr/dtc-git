import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { NAVIGATION_ITEMS, hasRoleAccess, type NavItemConfig } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const SECTION_ORDER: NavItemConfig['section'][] = [
  'Operations',
  'Quality & Compliance',
  'Administration',
];

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const { effectiveRole } = useAuth();

  const groupedItems = SECTION_ORDER.map((section) => ({
    section,
    items: NAVIGATION_ITEMS.filter(
      (item) => item.section === section && hasRoleAccess(effectiveRole, item.allowedRoles)
    ),
  })).filter((group) => group.items.length > 0);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B192C] text-slate-200 select-none">
      {/* Brand identity */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-lg bg-blue-600 text-white font-semibold text-xs flex items-center justify-center shrink-0 tracking-tight"
            aria-hidden="true"
          >
            DTC
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate tracking-tight">
              DTC Calibration
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Dorar Tammam Contracting
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav
        aria-label="Primary"
        className="flex-1 overflow-y-auto scrollbar-subtle px-3 py-4 space-y-5"
      >
        {groupedItems.map((group) => (
          <div key={group.section}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400 tracking-wide">
              {group.section}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <NavLink
                      to={item.path}
                      end={item.path === '/'}
                      onClick={onCloseMobile}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-300 hover:text-white hover:bg-[#112540]'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Quiet organizational footer */}
      <div className="px-5 py-3.5 border-t border-white/10 shrink-0">
        <div className="text-[11px] text-slate-400 leading-snug">
          Dorar Tammam Contracting EST
        </div>
        <div className="text-[11px] text-slate-500 mt-0.5">Riyadh, Saudi Arabia</div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 border-r border-[#06101F]">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
