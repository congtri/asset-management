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
import { PortfolioPlannerGuidePage } from './pages/PortfolioPlannerGuide'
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
        <Route
          path="/tools/portfolio-planner/guide"
          element={<PortfolioPlannerGuidePage />}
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
