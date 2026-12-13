import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { PwaUpdateProvider } from './components/PwaUpdatePrompt'
import { ToastProvider } from './components/toast'
import { useI18n } from './i18n'
import { ActivityPage } from './pages/Activity'
import { AssetsPage } from './pages/Assets'
import { OverviewPage } from './pages/Overview'
import { ReportsPage } from './pages/Reports'
import { SettingsPage } from './pages/Settings'
import { ToolsPage } from './pages/Tools'
import { PreEarningsPage } from './pages/PreEarnings'
import { TradeJournalPage } from './pages/TradeJournal'
import { PortfolioRiskPage } from './pages/PortfolioRisk'
import { PortfolioPlannerPage } from './pages/PortfolioPlanner'
import { PortfolioSimulationPage } from './pages/PortfolioSimulation'
import { GoldPricesPage } from './pages/GoldPrices'
import { UnlockScreen } from './pages/Unlock'
import { WelcomePage } from './pages/Welcome'
import { AppProvider, useApp } from './store/app'

function Splash() {
  return (
    <div className="splash">
      <span className="brand-mark brand-mark-lg" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="splash-name">Asset Ledger</span>
      <span className="spinner" aria-hidden="true" />
    </div>
  )
}

function AppGate() {
  const { t } = useI18n()
  const { ready, settings, locked } = useApp()

  if (!ready) return <Splash />

  if (!settings) {
    return (
      <div className="unlock">
        <div className="unlock-card">
          <span className="unlock-icon">
            <span aria-hidden="true">!</span>
          </span>
          <h1>{t('Could not open local storage')}</h1>
          <p className="muted">
            {t('Check that this browser allows IndexedDB, then reload the app.')}
          </p>
        </div>
      </div>
    )
  }

  if (locked) return <UnlockScreen />
  if (!settings.onboardingComplete) return <WelcomePage />

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/activity" element={<ActivityPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/tools" element={<ToolsPage />} />
        <Route path="/tools/pre-earnings" element={<PreEarningsPage />} />
        <Route path="/tools/trade-journal" element={<TradeJournalPage />} />
        <Route path="/tools/portfolio-risk" element={<PortfolioRiskPage />} />
        <Route path="/tools/portfolio-planner" element={<PortfolioPlannerPage />} />
        <Route
          path="/tools/portfolio-planner/simulation"
          element={<PortfolioSimulationPage />}
        />
        <Route path="/tools/gold-prices" element={<GoldPricesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

export default function App() {
  useEffect(() => {
    const preventContextMenu = (event: MouseEvent) => event.preventDefault()
    document.addEventListener('contextmenu', preventContextMenu, true)
    return () => document.removeEventListener('contextmenu', preventContextMenu, true)
  }, [])

  useEffect(() => {
    const EDGE = 24
    let startX = 0
    let startY = 0
    let tracking = false
    let edgeSwipeAt = 0
    let edgeSwipeUrl = ''
    let edgeSwipeState: unknown = null

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        tracking = false
        return
      }
      const touch = event.touches[0]
      startX = touch.clientX
      startY = touch.clientY
      tracking =
        touch.clientX <= EDGE ||
        touch.clientX >= window.innerWidth - EDGE
    }

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking || event.touches.length !== 1) return
      const touch = event.touches[0]
      const deltaX = touch.clientX - startX
      const deltaY = touch.clientY - startY
      if (Math.abs(deltaX) > 12 && Math.abs(deltaX) > Math.abs(deltaY)) {
        edgeSwipeAt = Date.now()
        edgeSwipeUrl = window.location.href
        edgeSwipeState = window.history.state
        event.preventDefault()
        tracking = false
      }
    }

    const onPopState = (event: PopStateEvent) => {
      // A browser back/forward swipe fires popstate. Restore the guarded URL
      // before React Router sees it, while leaving the hardware back button
      // and normal in-app navigation untouched.
      if (edgeSwipeAt === 0 || Date.now() - edgeSwipeAt > 2000) return
      event.stopImmediatePropagation()
      window.history.pushState(edgeSwipeState, '', edgeSwipeUrl)
      edgeSwipeAt = 0
    }

    document.addEventListener('touchstart', onTouchStart, { passive: true })
    document.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('popstate', onPopState, true)
    return () => {
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('popstate', onPopState, true)
    }
  }, [])

  return (
    <PwaUpdateProvider>
      <AppProvider>
        <ToastProvider>
          <AppGate />
        </ToastProvider>
      </AppProvider>
    </PwaUpdateProvider>
  )
}
