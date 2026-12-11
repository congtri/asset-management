import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { AssetForm } from '../components/AssetForm'
import { LiabilityManager } from '../components/LiabilityManager'
import { Icon } from '../components/icons'
import { Money } from '../components/Money'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  LinkButton,
  PageHeader,
  Segmented,
} from '../components/ui'
import { db } from '../db/db'
import {
  fetchGoldQuotes,
  goldPricePerUnit,
  goldProductCode,
  goldProductLabel,
} from '../domain/gold'
import { formatMoney, formatNumber, formatPercent, roundVnd } from '../domain/money'
import { gainLossOf } from '../domain/performance'
import { assetUnitPrice, dummyQuote, priceAsset } from '../domain/prices'
import { fetchStockQuote } from '../domain/stock'
import { ASSET_GROUPS, GROUP_META, type Asset, type Quote } from '../domain/types'
import { useI18n } from '../i18n'
import { useApp } from '../store/app'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchStockQuoteWithRetry(symbol: string): Promise<Quote> {
  try {
    return await fetchStockQuote(symbol)
  } catch {
    await sleep(700)
    return fetchStockQuote(symbol)
  }
}

export function AssetsPage() {
  const { t, locale } = useI18n()
  const { settings } = useApp()
  const { showToast } = useToast()
  const assets = useLiveQuery(() => db.assets.toArray(), [])
  const liabilities = useLiveQuery(() => db.liabilities.toArray(), [])
  const [activeTab, setActiveTab] = useState<'assets' | 'liabilities'>('assets')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Asset | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [deleting, setDeleting] = useState<Asset | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [expandedPriceAssetId, setExpandedPriceAssetId] = useState<string | null>(null)

  const assetList = assets ?? []
  const active = assetList.filter((asset) => !asset.archived)
  const archived = assetList.filter((asset) => asset.archived)
  const visible = showArchived ? assetList : active
  const priceable = active.filter(
    (asset) =>
      asset.priceKind !== undefined &&
      asset.symbol !== undefined &&
      asset.symbol.length > 0 &&
      (asset.quantity ?? 0) > 0,
  )

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (asset: Asset) => {
    setEditing(asset)
    setFormOpen(true)
  }

  const toggleArchive = async (asset: Asset) => {
    await db.assets.update(asset.id, {
      archived: !asset.archived,
      updatedAt: new Date().toISOString(),
    })
    showToast(t(asset.archived ? 'Asset restored' : 'Asset archived'))
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await db.assets.delete(deleting.id)
      if (editing?.id === deleting.id) {
        setEditing(null)
        setFormOpen(false)
      }
      setDeleting(null)
      showToast(t('Asset deleted'))
    } catch {
      showToast(t('Could not delete asset. Try again.'), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  const refreshPrices = async () => {
    if (priceable.length === 0) {
      showToast(t('No priced assets to refresh. Add a symbol to a stock or gold asset.'), 'info')
      return
    }
    setRefreshing(true)
    try {
      const basis = settings?.goldBasis ?? 'buyBack'
      const now = new Date()
      const goldAssets = priceable.filter((asset) => asset.priceKind === 'gold')
      const stockAssets = priceable.filter((asset) => asset.priceKind === 'stock')

      let goldQuotes: Map<string, Quote> | null = null
      if (goldAssets.length > 0) {
        try {
          goldQuotes = await fetchGoldQuotes()
        } catch {
          goldQuotes = null
        }
      }

      let updated = 0
      const applyQuote = async (asset: Asset, quote: Quote) => {
        await db.quotes.put(quote)
        await db.assets.update(asset.id, {
          unitPrice: assetUnitPrice(asset, quote, basis),
          value: priceAsset(asset, quote, basis),
          ...(asset.priceKind === 'gold'
            ? {
                shopBuyPrice: goldPricePerUnit(quote, 'buyBack', asset.unit),
                shopSellPrice: goldPricePerUnit(quote, 'market', asset.unit),
              }
            : {}),
          updatedAt: now.toISOString(),
        })
        updated += 1
      }

      const failedSymbols: string[] = []
      for (const [index, asset] of stockAssets.entries()) {
        if (index > 0) await sleep(500)
        let quote: Quote
        try {
          quote = await fetchStockQuoteWithRetry(asset.symbol!)
        } catch (error) {
          failedSymbols.push(asset.symbol!)
          console.warn(`Live stock price unavailable for ${asset.symbol}`, error)
          quote = dummyQuote('stock', asset.symbol!, now)
        }
        await applyQuote(asset, quote)
      }

      for (const asset of goldAssets) {
        const quote = goldQuotes?.get(goldProductCode(asset.symbol))
        if (quote) {
          await applyQuote(asset, quote)
        } else {
          failedSymbols.push(goldProductLabel(asset.symbol, locale))
          await applyQuote(asset, dummyQuote('gold', asset.symbol!, now))
        }
      }

      showToast(
        failedSymbols.length > 0
          ? t('Updated {count} prices. Demo prices used for {symbols}.', {
              count: updated,
              symbols: failedSymbols.join(', '),
            })
          : t('Updated {count} prices', { count: updated }),
        failedSymbols.length > 0 ? 'info' : 'success',
      )
    } finally {
      setRefreshing(false)
    }
  }

  const groups = ASSET_GROUPS.map((group) => ({
    group,
    items: visible
      .filter((asset) => asset.group === group)
      .sort((a, b) => b.value - a.value),
  })).filter((entry) => entry.items.length > 0)

  return (
    <>
      <PageHeader
        title={t('Assets')}
        subtitle={t(
          activeTab === 'assets'
            ? 'Everything you own, grouped and valued in VND.'
            : 'Manage your debts and repayment obligations.',
        )}
        actionsClassName={activeTab === 'assets' ? 'assets-page-actions' : undefined}
        actions={activeTab === 'assets' ? (
          <>
            <Button
              variant="soft"
              icon="refresh"
              onClick={() => void refreshPrices()}
              loading={refreshing}
              disabled={assets === undefined}
            >
              {t('Refresh prices')}
            </Button>
            <Button icon="plus" onClick={openAdd}>
              {t('Add asset')}
            </Button>
          </>
        ) : undefined}
      />

      <Segmented
        value={activeTab}
        options={[
          { value: 'assets', label: t('Assets') },
          { value: 'liabilities', label: t('Liabilities') },
        ]}
        onChange={setActiveTab}
        ariaLabel={t('Assets and liabilities')}
      />

      {activeTab === 'liabilities' ? (
        liabilities === undefined ? (
          <div className="assets-loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>{t('Loading…')}</span>
          </div>
        ) : (
          <LiabilityManager liabilities={liabilities} />
        )
      ) : assets === undefined ? (
        <div className="assets-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>{t('Loading…')}</span>
        </div>
      ) : assets.length === 0 ? (
        <Card>
          <EmptyState
            icon="wallet"
            title={t('Add your first asset')}
            body={t('Start with a bank account, a gold ring or a stock holding.')}
            action={
              <Button icon="plus" onClick={openAdd}>
                {t('Add asset')}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="toolbar">
            <span className="muted">
              {t('{count} active assets', { count: active.length })}
              {archived.length > 0 ? ` · ${t('{count} archived', { count: archived.length })}` : ''}
            </span>
            {archived.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowArchived((value) => !value)}
              >
                {t(showArchived ? 'Hide archived' : 'Show archived')}
              </Button>
            )}
          </div>

          {groups.length === 0 ? (
            <Card>
              <EmptyState
                icon="wallet"
                title={t('No active assets')}
                body={t('Archived assets are excluded from net worth.')}
                action={
                  <Button variant="soft" onClick={() => setShowArchived(true)}>
                    {t('Show archived')}
                  </Button>
                }
              />
            </Card>
          ) : (
            groups.map(({ group, items }) => {
              const subtotal = items.reduce((sum, asset) => sum + asset.value, 0)
              return (
                <Card
                  key={group}
                  title={
                    <span className="group-title">
                      <span
                        className="legend-dot"
                        style={{ background: GROUP_META[group].color }}
                        aria-hidden="true"
                      />
                      {t(GROUP_META[group].label)}
                    </span>
                  }
                  subtitle={t('{count} assets', { count: items.length })}
                  actions={<span className="group-total num">{formatMoney(subtotal, locale)}</span>}
                  padded={false}
                  className="assets-card"
                >
                  <ul className="asset-list">
                    {items.map((asset) => {
                      const isGold = asset.priceKind === 'gold'
                      const meta: string[] = []
                      if (asset.quantity !== undefined) {
                        meta.push(
                          `${formatNumber(asset.quantity, locale, 4)} ${
                            asset.unit ?? ''
                          }`.trim(),
                        )
                      }
                      if (asset.symbol) {
                        meta.push(
                          isGold
                            ? goldProductLabel(asset.symbol, locale)
                            : asset.symbol,
                        )
                      }
                      const costTotal =
                        asset.buyTotal ??
                        (asset.quantity !== undefined && asset.buyPrice !== undefined
                          ? roundVnd(asset.quantity * asset.buyPrice)
                          : undefined)
                      const costPerUnit =
                        costTotal !== undefined &&
                        asset.quantity !== undefined &&
                        asset.quantity > 0
                          ? roundVnd(costTotal / asset.quantity)
                          : undefined
                      const isInvestment = asset.priceKind === 'stock' || isGold
                      const priceUnit = t(
                        asset.unit?.trim() || (isGold ? 'tael' : 'share'),
                      )
                      const marketPrice =
                        asset.unitPrice ??
                        (isGold
                          ? settings?.goldBasis === 'market'
                            ? asset.shopSellPrice ?? asset.shopBuyPrice
                            : asset.shopBuyPrice ?? asset.shopSellPrice
                          : undefined)
                      const isPriceDetailsExpanded = expandedPriceAssetId === asset.id
                      const priceDetailsId = `asset-price-details-${asset.id}`
                      const currentForGain =
                        isGold &&
                        asset.shopBuyPrice !== undefined &&
                        asset.quantity !== undefined
                          ? roundVnd(asset.quantity * asset.shopBuyPrice)
                          : undefined
                      const performance = gainLossOf(asset, currentForGain)
                      const summaryContent = (
                        <>
                          <div className="asset-ident">
                            <div className="asset-text">
                              <span className="asset-name">
                                {asset.name}
                                {asset.archived && (
                                  <Badge tone="neutral">{t('Archived')}</Badge>
                                )}
                              </span>
                              <span className="asset-meta">
                                {meta.join(' · ')}
                                {meta.length > 0 && asset.note ? ' · ' : ''}
                                {asset.note ?? ''}
                              </span>
                            </div>
                          </div>
                          <div className="asset-value">
                            <Money value={asset.value} />
                            {performance && (
                              <span
                                className={`asset-gain ${
                                  performance.delta >= 0 ? 'is-up' : 'is-down'
                                }`}
                              >
                                {formatMoney(performance.delta, locale, { signed: true })}
                                {` (${formatPercent(performance.percent, locale)})`}
                              </span>
                            )}
                          </div>
                        </>
                      )
                      return (
                        <li key={asset.id} className="asset-row">
                          {isInvestment ? (
                            <button
                              type="button"
                              className="asset-summary"
                              aria-expanded={isPriceDetailsExpanded}
                              aria-controls={priceDetailsId}
                              aria-label={t(
                                isPriceDetailsExpanded
                                  ? 'Hide price details for {name}'
                                  : 'Show price details for {name}',
                                { name: asset.name },
                              )}
                              onClick={() =>
                                setExpandedPriceAssetId((current) =>
                                  current === asset.id ? null : asset.id,
                                )
                              }
                            >
                              {summaryContent}
                              <Icon
                                name="chevronDown"
                                size={16}
                                className="asset-detail-chevron"
                              />
                            </button>
                          ) : (
                            <div className="asset-summary is-static">{summaryContent}</div>
                          )}
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openEdit(asset)}
                              aria-label={t('Edit {name}', { name: asset.name })}
                              title={t('Edit')}
                            >
                              <Icon name="edit" size={18} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => void toggleArchive(asset)}
                              aria-label={t(asset.archived ? 'Restore {name}' : 'Archive {name}', {
                                name: asset.name,
                              })}
                              title={t(asset.archived ? 'Restore' : 'Archive')}
                            >
                              <Icon name={asset.archived ? 'restore' : 'archive'} size={18} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn danger"
                              onClick={() => setDeleting(asset)}
                              aria-label={t('Delete {name}', { name: asset.name })}
                              title={t('Delete')}
                            >
                              <Icon name="trash" size={18} />
                            </button>
                          </div>
                          {isInvestment && (
                            <div
                              id={priceDetailsId}
                              className="asset-price-details"
                              hidden={!isPriceDetailsExpanded}
                            >
                              <h3>{t('Price details')}</h3>
                              <dl className="asset-price-list">
                                <div>
                                  <dt>
                                    {t('Buy price')} <span>/ {priceUnit}</span>
                                  </dt>
                                  <dd>
                                    {costPerUnit === undefined
                                      ? '—'
                                      : formatMoney(costPerUnit, locale)}
                                  </dd>
                                </div>
                                <div>
                                  <dt>
                                    {t('Market price')} <span>/ {priceUnit}</span>
                                  </dt>
                                  <dd>
                                    {marketPrice === undefined
                                      ? '—'
                                      : formatMoney(marketPrice, locale)}
                                  </dd>
                                </div>
                                {isGold && asset.shopBuyPrice !== undefined && (
                                  <div>
                                    <dt>
                                      {t('Shop buy-in')} <span>/ {priceUnit}</span>
                                    </dt>
                                    <dd>{formatMoney(asset.shopBuyPrice, locale)}</dd>
                                  </div>
                                )}
                                {isGold && asset.shopSellPrice !== undefined && (
                                  <div>
                                    <dt>
                                      {t('Shop sell-out')} <span>/ {priceUnit}</span>
                                    </dt>
                                    <dd>{formatMoney(asset.shopSellPrice, locale)}</dd>
                                  </div>
                                )}
                                {costTotal !== undefined && (
                                  <div>
                                    <dt>{t('Cost')}</dt>
                                    <dd>{formatMoney(costTotal, locale)}</dd>
                                  </div>
                                )}
                              </dl>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )
            })
          )}

          <p className="page-note">
            {t(
              'Gold prices come from vang.today. Stock prices come from DNSE through a same-origin hosting function. The app shows shop buy-in and sell-out prices; the valuation basis can be changed in',
            )}{' '}
            <Link className="text-link" to="/settings">
              {t('Settings')}
            </Link>
            . {t('Archived assets are excluded from net worth.')}
          </p>
        </>
      )}

      {activeTab === 'assets' && formOpen && (
        <AssetForm
          key={editing?.id ?? 'new'}
          asset={editing}
          open={formOpen}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false)
            showToast(t(editing ? 'Asset updated' : 'Asset added'))
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('Delete asset?')}
        body={
          <p>
            {t(
              'This permanently removes {name} from the balance sheet and overview. Past snapshots and journal entries are kept.',
              { name: deleting?.name ?? '' },
            )}
          </p>
        }
        confirmLabel={t('Delete')}
        cancelLabel={t('Cancel')}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
        busy={deleteBusy}
      />

      {activeTab === 'assets' && !formOpen && active.length > 0 && (
        <div className="assets-footer">
          <LinkButton to="/reports" variant="ghost" icon="chart">
            {t('See quarterly reports')}
          </LinkButton>
        </div>
      )}
    </>
  )
}
