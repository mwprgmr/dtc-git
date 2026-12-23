import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { NAVIGATION_ITEMS, hasRoleAccess, type NavItemConfig } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../ui/BrandLogo';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const SECTION_ORDER: NavItemConfig['section'][] = [
  'Operations',
  'Quality & Compliance',
  'Administration',
];

export function Sidebar({
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const { effectiveRole } = useAuth();

  const groupedItems = SECTION_ORDER.map((section) => ({
    section,
    items: NAVIGATION_ITEMS.filter(
      (item) => item.section === section && hasRoleAccess(effectiveRole, item.allowedRoles)
    ),
  })).filter((group) => group.items.length > 0);

  const renderSidebarContent = (isMobile: boolean) => {
    const isRail = !isMobile && collapsed;

    return (
      <div className="flex flex-col h-full bg-[#0B2B48] text-slate-200 select-none">
        {/* Official DTC logo plate */}
        <div
          className={`h-[72px] border-b border-white/10 shrink-0 flex items-center ${
            isRail ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <NavLink
            to="/"
            onClick={onCloseMobile}
            aria-label="DTC Calibration Management System Home"
            className="min-w-0 transition-transform duration-150 hover:scale-[1.02] active:scale-[0.99]"
          >
            {isRail ? (
              <div className="bg-white rounded-lg px-2 py-1.5 shadow-xs font-display font-extrabold text-xs tracking-tight flex items-center justify-center">
                <span className="text-[#D92014]">D</span>
                <span className="text-[#0B2B48]">T</span>
                <span className="text-[#D92014]">C</span>
              </div>
            ) : (
              <BrandLogo onWhitePlate compact className="max-w-[180px]" />
            )}
          </NavLink>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        {/* Navigation groups */}
        <nav
          aria-label="Primary"
          className={`flex-1 overflow-y-auto scrollbar-subtle py-4 space-y-5 ${
            isRail ? 'px-2' : 'px-3'
          }`}
        >
          {groupedItems.map((group) => (
            <div key={group.section}>
              {!isRail && (
                <div className="px-2.5 mb-2 text-[11px] font-display font-bold text-[#B8B0A2] tracking-wider">
                  {group.section}
                </div>
              )}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.id}>
                      <NavLink
                        to={item.path}
                        end={item.path === '/'}
                        title={isRail ? item.label : undefined}
                        onClick={onCloseMobile}
                        className={({ isActive }) =>
                          `group relative flex items-center rounded-lg text-[13px] font-medium transition-all duration-150 whitespace-nowrap ${
                            isRail ? 'justify-center p-2.5' : 'gap-2.5 px-2.5 py-2'
                          } ${
                            isActive
                              ? 'bg-[#D92014] text-white font-semibold shadow-sm'
                              : 'text-slate-200/90 hover:text-white hover:bg-[#113A5F]'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon
                              className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                                isActive ? 'text-white' : 'text-slate-300 group-hover:text-white group-hover:translate-x-0.5'
                              }`}
                            />
                            {!isRail && <span className="truncate">{item.label}</span>}
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom organization info & desktop collapse button */}
        <div className="border-t border-white/10 shrink-0 px-3 py-3">
          {!isRail && (
            <div className="px-2 mb-2">
              <div className="text-[11px] font-display font-bold text-white tracking-wide leading-snug">
                Dorar Tammam Contracting
              </div>
              <div className="text-[11px] text-[#B8B0A2] mt-0.5">Riyadh, Saudi Arabia</div>
            </div>
          )}

          {!isMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={isRail ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`w-full flex items-center rounded-lg py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-[#113A5F] transition-colors ${
                isRail ? 'justify-center px-2' : 'gap-2 px-2'
              }`}
            >
              {isRail ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <>
                  <PanelLeftClose className="w-4 h-4" />
                  <span>Collapse Menu</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 border-r border-[#061829] transition-all duration-200 ease-out ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#061829]/60 backdrop-blur-[2px] animate-enter-fade"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10 shadow-2xl animate-slide-right">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
