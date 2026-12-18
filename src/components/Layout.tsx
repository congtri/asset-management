import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { matchPath, NavLink, useLocation } from 'react-router-dom'
import { useI18n } from '../i18n'
import { APP_VERSION } from '../appVersion'
import { useApp } from '../store/app'
import { Icon, type IconName } from './icons'
import { PullToRefresh } from './PullToRefresh'
import { usePriceRefresh } from './PriceRefresh'

interface NavItem {
  to: string
  label: string
  icon: IconName
  end?: boolean
}

const NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: 'home', end: true },
  { to: '/assets', label: 'Assets', icon: 'wallet' },
  { to: '/activity', label: 'Activity', icon: 'pulse' },
  { to: '/reports', label: 'Reports', icon: 'chart' },
  { to: '/tools', label: 'Tools', icon: 'tools' },
  { to: '/settings', label: 'Settings', icon: 'sliders' },
]

const MOBILE_NAV = NAV.filter((item) => item.to !== '/settings')

/** Routes that display or calculate stock and gold valuations. */
const PRICE_REFRESH_PATHS = new Set([
  '/',
  '/assets',
  '/tools/trade-journal',
  '/tools/portfolio-risk',
  '/tools/portfolio-planner',
  '/tools/gold-prices',
])

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="brand-name">Asset Ledger</span>
    </div>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const { refreshing, refreshPrices } = usePriceRefresh()
  const mobileHeaderRef = useRef<HTMLElement>(null)
  const { settings } = useApp()
  const { pathname } = useLocation()
  const encrypted = Boolean(settings?.encryption)
  const activeTabIndex = MOBILE_NAV.findIndex((item) =>
    matchPath({ path: item.to, end: item.end ?? false }, pathname),
  )
  const canPullRefresh = PRICE_REFRESH_PATHS.has(pathname)

  // The mobile header is fixed, so publish its measured height and let the main
  // area reserve exactly that much space instead of guessing a constant.
  useLayoutEffect(() => {
    const header = mobileHeaderRef.current
    if (!header) return
    const sync = () => {
      document.documentElement.style.setProperty(
        '--mobile-top-height',
        `${header.getBoundingClientRect().height}px`,
      )
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(header)
    window.addEventListener('resize', sync)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', sync)
      document.documentElement.style.removeProperty('--mobile-top-height')
    }
  }, [])

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        {t('Skip to content')}
      </a>
      <aside className="sidebar">
        <Brand />
        <nav className="nav" aria-label={t('Main navigation')}>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? 'is-active' : ''}`}
            >
              <Icon name={item.icon} size={19} />
              <span>{t(item.label)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className={`security-chip ${encrypted ? 'is-on' : ''}`}>
            <Icon name={encrypted ? 'lock' : 'shield'} size={15} />
            <span>{t(encrypted ? 'Encrypted' : 'Local only')}</span>
          </div>
          <span className="version">v{APP_VERSION}</span>
        </div>
      </aside>

      <header className="mobile-top" ref={mobileHeaderRef}>
        <Brand />
        <div className="mobile-top-actions">
          <span className={`security-chip ${encrypted ? 'is-on' : ''}`}>
            <Icon name={encrypted ? 'lock' : 'shield'} size={15} />
            <span>{t(encrypted ? 'Encrypted' : 'Local only')}</span>
          </span>
          <NavLink
            to="/settings"
            className={({ isActive }) => `mobile-settings ${isActive ? 'is-active' : ''}`}
            aria-label={t('Settings')}
            title={t('Settings')}
          >
            <Icon name="sliders" size={19} />
          </NavLink>
        </div>
      </header>

      <main className="main" id="main">
        <div className="page">{children}</div>
      </main>

      <PullToRefresh
        enabled={canPullRefresh}
        refreshing={refreshing}
        onRefresh={() =>
          refreshPrices({ includeGoldQuotes: pathname === '/tools/gold-prices' })
        }
      />

      <nav className="tabbar" aria-label={t('Main navigation')}>
        <span
          className="tabbar-indicator"
          aria-hidden="true"
          style={{
            opacity: activeTabIndex === -1 ? 0 : 1,
            transform: `translateX(${Math.max(activeTabIndex, 0) * 100}%)`,
          }}
        />
        {MOBILE_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `tab ${isActive ? 'is-active' : ''}`}
          >
            <Icon name={item.icon} size={21} />
            <span>{t(item.label)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
