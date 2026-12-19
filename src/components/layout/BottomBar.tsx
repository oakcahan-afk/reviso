import { NavLink } from 'react-router';
import { NAV_ITEMS } from './navItems';

export function BottomBar() {
  return (
    <nav
      aria-label="Navigation mobile"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-950/95 backdrop-blur"
    >
      <div className="grid grid-cols-5 h-14">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'text-neutral-950 dark:text-neutral-50'
                  : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
              }`
            }
          >
            <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-full leading-tight">{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
