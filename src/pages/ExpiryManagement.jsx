import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import {
  X,
  Warehouse,
  Package,
  Layers,
  AlertTriangle,
  AlertOctagon,
  Clock,
  Calendar,
  CheckCircle2,
  Plus,
  SlidersHorizontal,
  Download,
  Eye,
  ArrowRight,
  Search,
  RotateCcw,
  ChevronDown,
  Check,
  Printer,
  ShieldAlert,
  Flame,
  Archive,
  RefreshCw,
  Loader2,
} from 'lucide-react'
import { printSpecificElement } from '../utils/printHelper'
import { getEslInfo } from '../utils/eslHelper'
import { apiRequest } from '../services/api'
import DataLoader from '../components/common/DataLoader'
import CustomSelect from '../components/common/SearchableSelect'

export default function ExpiryManagement() {
  // Toast notifications state
  const [toastMessage, setToastMessage] = useState(null)
  const triggerToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3500)
  }

  // Active filter tab: ALL, EXPIRED, CRITICAL_30, NEAR_60, NEAR_90, HEALTHY
  const [activeTab, setActiveTab] = useState('ALL')

  // Filter toolbar state
  const [filterCategory, setFilterCategory] = useState('ALL')
  const [filterAction, setFilterAction] = useState('ALL')
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  // Modals
  const [showLogDisposalModal, setShowLogDisposalModal] = useState(false)
  const [showDetailModal, setShowDetailModal] = useState(null)
  const [detailQrUrl, setDetailQrUrl] = useState('')

  useEffect(() => {
    if (showDetailModal) {
      const payload = JSON.stringify({
        type: 'WMS_EXPIRY_AUDIT',
        batch: showDetailModal.batchNo,
        sku: showDetailModal.sku,
        product: showDetailModal.productName,
        expDate: showDetailModal.expDate,
        location: showDetailModal.location,
        qty: `${showDetailModal.stockQty} ${showDetailModal.unit}`,
        status: showDetailModal.status,
      })
      QRCode.toDataURL(payload, { width: 140, margin: 1 })
        .then((url) => setDetailQrUrl(url))
        .catch(() => {})
    } else {
      setDetailQrUrl('')
    }
  }, [showDetailModal])

  // Disposal form state
  const [formBatchId, setFormBatchId] = useState('')
  const [formActionType, setFormActionType] = useState('Write-Off & Disposal')
  const [formReason, setFormReason] = useState('')
  const [formApprovedBy, setFormApprovedBy] = useState('Kiran Maddheshiya (Store Manager)')
  const [formDisposalLocation, setFormDisposalLocation] = useState('Hazardous Waste Yard - Section D')

  // Loading & Submission states
  const [expiryList, setExpiryList] = useState([])
  const [loading, setLoading] = useState(true)
  const [isDisposing, setIsDisposing] = useState(false)
  const [isTogglingQuarantine, setIsTogglingQuarantine] = useState(false)

  // Load Expiry Registry strictly synchronized with MongoDB
  const loadExpiryData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [grnRes, prodRes] = await Promise.allSettled([
        apiRequest('/grn'),
        apiRequest('/product'),
      ])

      let prods = []
      if (prodRes.status === 'fulfilled' && Array.isArray(prodRes.value)) {
        prods = prodRes.value
      }

      let items = []
      let idCounter = 1

      // 1. Incorporate products from MongoDB Product catalog
      prods.forEach((p) => {
        const expDateStr = p.expiryDate || '2027-12-31'
        const expTime = new Date(expDateStr).getTime()
        const nowTime = new Date().getTime()
        const daysRemaining = Math.round((expTime - nowTime) / (1000 * 3600 * 24))
        const isExpired = daysRemaining <= 0
        const isCritical = daysRemaining > 0 && daysRemaining <= 30
        const isNear60 = daysRemaining > 30 && daysRemaining <= 60
        const isNear90 = daysRemaining > 60 && daysRemaining <= 90

        let status = 'HEALTHY'
        if (isExpired) status = 'EXPIRED'
        else if (isCritical) status = 'CRITICAL_30'
        else if (isNear60) status = 'NEAR_60'
        else if (isNear90) status = 'MONITOR_90'

        const isQuarantined =
          p.labStatus === 'Quarantine' ||
          p.labStatus === 'On Hold' ||
          (Number(p.reservedQty) > 0 && Number(p.reservedQty) >= Number(p.currentStock))

        items.push({
          id: idCounter++,
          _id: p._id,
          productId: p._id,
          batchNo: p.batchNo || `BTH-${p.sku?.slice(-4) || '2026'}`,
          sku: p.sku || 'SKU-GEN',
          productName: p.name,
          category: p.category || 'Warehouse Stock',
          shade: p.storageZone || 'Shed 1 (General Stores)',
          location: p.binLocation || p.storageZone || 'Bay A',
          mfgDate: p.mfgDate || new Date(p.createdAt || Date.now()).toISOString().split('T')[0],
          expDate: expDateStr,
          daysRemaining: isNaN(daysRemaining) ? 180 : daysRemaining,
          status,
          stockQty: p.currentStock || 0,
          reservedQty: p.reservedQty || 0,
          unit: p.baseUnit || 'Kg',
          packQty: Math.max(1, Math.round((p.currentStock || 1) / (p.packSize || 1))),
          packUnit: p.outerPackaging || 'Packs',
          supplier: 'Registered Warehouse Stock',
          quarantined: isQuarantined,
          rawProduct: p,
        })
      })

      // 2. Also check GRN materials that may have unique inward lots
      if (grnRes.status === 'fulfilled' && Array.isArray(grnRes.value)) {
        grnRes.value.forEach((g) => {
          if (g.materials && g.materials.length > 0) {
            g.materials.forEach((m) => {
              const alreadyExists = items.some((it) => it.sku === m.sku && it.batchNo === m.batchNo)
              if (!alreadyExists && m.batchNo) {
                const expDateStr = m.expiryDate || '2027-06-30'
                const expTime = new Date(expDateStr).getTime()
                const nowTime = new Date().getTime()
                const daysRemaining = Math.round((expTime - nowTime) / (1000 * 3600 * 24))
                const isExpired = daysRemaining <= 0
                const isCritical = daysRemaining > 0 && daysRemaining <= 30
                const isNear60 = daysRemaining > 30 && daysRemaining <= 60
                const isNear90 = daysRemaining > 60 && daysRemaining <= 90

                let status = 'HEALTHY'
                if (isExpired) status = 'EXPIRED'
                else if (isCritical) status = 'CRITICAL_30'
                else if (isNear60) status = 'NEAR_60'
                else if (isNear90) status = 'MONITOR_90'

                const matchedP = prods.find((p) => p.sku === m.sku || p.name === m.productName)

                items.push({
                  id: idCounter++,
                  _id: matchedP?._id || null,
                  productId: matchedP?._id || null,
                  batchNo: m.batchNo || `BTH-${g.grnNo?.slice(-4) || '2026'}`,
                  sku: m.sku || 'SKU-GEN-01',
                  productName: m.productName,
                  category: matchedP?.category || 'Warehouse Stock',
                  shade: g.shade || 'Main Yard',
                  location: m.location || g.shade || 'Bay A',
                  mfgDate: m.mfgDate || new Date(g.createdAt || Date.now()).toISOString().split('T')[0],
                  expDate: expDateStr,
                  daysRemaining: isNaN(daysRemaining) ? 180 : daysRemaining,
                  status,
                  stockQty: matchedP ? matchedP.currentStock : (m.packageQty || 100),
                  reservedQty: matchedP?.reservedQty || 0,
                  unit: m.packagingUnit || matchedP?.baseUnit || 'Units',
                  packQty: m.packageQty || 10,
                  packUnit: m.packagingUnit || 'Packs',
                  supplier: g.supplierName || 'Inward Consignment',
                  quarantined: isExpired || matchedP?.labStatus === 'Quarantine' || matchedP?.labStatus === 'On Hold',
                  rawProduct: matchedP,
                })
              }
            })
          }
        })
      }

      setExpiryList(items)
    } catch {
      triggerToast('Error loading expiry registry from database')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadExpiryData()
  }, [loadExpiryData])

  // Summary Metrics calculations
  const stats = useMemo(() => {
    const expiredCount = expiryList.filter((x) => x.daysRemaining <= 0).length
    const criticalCount = expiryList.filter((x) => x.daysRemaining > 0 && x.daysRemaining <= 30).length
    const near60Count = expiryList.filter((x) => x.daysRemaining > 30 && x.daysRemaining <= 60).length
    const monitor90Count = expiryList.filter((x) => x.daysRemaining > 60 && x.daysRemaining <= 90).length
    const healthyCount = expiryList.filter((x) => x.daysRemaining > 90).length

    const atRiskQty = expiryList
      .filter((x) => x.daysRemaining <= 60)
      .reduce((acc, curr) => acc + curr.stockQty, 0)

    const totalExpiredQty = expiryList
      .filter((x) => x.daysRemaining <= 0)
      .reduce((acc, curr) => acc + curr.stockQty, 0)

    return {
      expiredCount,
      criticalCount,
      near60Count,
      monitor90Count,
      healthyCount,
      atRiskQty,
      totalExpiredQty,
    }
  }, [expiryList])

  // Dynamic Batch Options for Searchable Disposal Select
  const disposalBatchOptions = useMemo(() => {
    return [
      { value: '', label: '-- Search & Choose Batch to Scrap / Write Off --' },
      ...expiryList.map((item) => ({
        value: String(item.id),
        label: `${item.batchNo} • ${item.productName} (In Stock: ${item.stockQty} ${item.unit}) • ${item.status}`,
      }))
    ]
  }, [expiryList])

  // Filtered List
  const filteredList = useMemo(() => {
    return expiryList.filter((item) => {
      // Tab filter
      if (activeTab === 'EXPIRED' && item.daysRemaining > 0) return false
      if (activeTab === 'CRITICAL_30' && (item.daysRemaining <= 0 || item.daysRemaining > 30)) return false
      if (activeTab === 'NEAR_60' && (item.daysRemaining <= 30 || item.daysRemaining > 60)) return false
      if (activeTab === 'MONITOR_90' && (item.daysRemaining <= 60 || item.daysRemaining > 90)) return false
      if (activeTab === 'HEALTHY' && item.daysRemaining <= 90) return false

      // Category filter
      if (filterCategory !== 'ALL' && item.category !== filterCategory) return false

      // Status/Action filter
      if (filterAction === 'QUARANTINED' && !item.quarantined) return false
      if (filterAction === 'AVAILABLE' && item.quarantined) return false

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchSku = item.sku.toLowerCase().includes(q)
        const matchBatch = item.batchNo.toLowerCase().includes(q)
        const matchName = item.productName.toLowerCase().includes(q)
        const matchLoc = item.location.toLowerCase().includes(q)
        if (!matchSku && !matchBatch && !matchName && !matchLoc) return false
      }

      // Date Range filter
      if (filterDateFrom && item.expDate < filterDateFrom) return false
      if (filterDateTo && item.expDate > filterDateTo) return false

      return true
    })
  }, [expiryList, activeTab, filterCategory, filterAction, filterDateFrom, filterDateTo, searchQuery])

  // Quarantining toggle — Persisted in MongoDB Atlas
  const handleToggleQuarantine = async (item) => {
    if (isTogglingQuarantine) return
    setIsTogglingQuarantine(true)
    const nextState = !item.quarantined

    try {
      const res = await apiRequest('/stock-adjust/toggle-quarantine', {
        method: 'POST',
        body: JSON.stringify({
          productId: item.productId || item._id,
          sku: item.sku,
          productName: item.productName,
          batchNo: item.batchNo,
          quarantined: nextState,
          quantity: item.stockQty,
          reason: nextState ? 'Expired or Near-Expiry lot locked in Quarantine' : 'Batch released from Quarantine',
        }),
      })

      setExpiryList((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, quarantined: nextState } : x))
      )
      triggerToast(
        res.message ||
          (nextState
            ? `Batch ${item.batchNo} is now LOCKED in Quarantine!`
            : `Batch ${item.batchNo} moved back to active stock.`)
      )
      loadExpiryData(true)
    } catch (err) {
      triggerToast(err.message || 'Failed to update quarantine status in database', 'error')
    } finally {
      setIsTogglingQuarantine(false)
    }
  }

  // Handle Disposal Write-off Submission — Persisted in MongoDB & Deducts Stock
  const handleDisposeSubmit = async (e) => {
    e.preventDefault()
    if (isDisposing) return

    if (!formBatchId) {
      triggerToast('Please select a batch for write-off / disposal.', 'error')
      return
    }

    const selectedItem = expiryList.find((x) => x.id === parseInt(formBatchId))
    if (!selectedItem) {
      triggerToast('Selected batch not found in registry.', 'error')
      return
    }

    if (!selectedItem.stockQty || selectedItem.stockQty <= 0) {
      triggerToast(`Cannot write-off expired stock: "${selectedItem.productName}" is currently Out of Stock (0 ${selectedItem.unit}).`, 'error')
      return
    }

    if (!formReason || !formReason.trim()) {
      triggerToast('Disposal reason and regulatory justification are mandatory.', 'error')
      return
    }

    setIsDisposing(true)
    try {
      const res = await apiRequest('/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          type: 'Expiry Write-Off',
          productId: selectedItem.productId || selectedItem._id || null,
          productName: selectedItem.productName,
          sku: selectedItem.sku,
          batchNo: selectedItem.batchNo,
          locationCode: selectedItem.location,
          previousQty: selectedItem.stockQty,
          adjustedQty: selectedItem.stockQty,
          variance: -selectedItem.stockQty,
          unit: selectedItem.unit,
          reason: formReason.trim(),
          reportedBy: formApprovedBy,
          notes: `Expired Stock Disposal — ${formActionType}. Location: ${formDisposalLocation}. Justification: ${formReason.trim()}`,
          status: 'Approved / Executed',
        }),
      })

      const voucher = res.adjNumber || 'ADJ-2026-EXP'
      setExpiryList((prev) => prev.filter((x) => x.id !== parseInt(formBatchId)))
      setShowLogDisposalModal(false)
      setFormBatchId('')
      setFormReason('')
      triggerToast(`Disposal complete! ${selectedItem.stockQty} ${selectedItem.unit} written off (Ledger: ${voucher}).`)
      loadExpiryData(true)
    } catch (err) {
      triggerToast(err.message || 'Failed to record disposal write-off in database', 'error')
    } finally {
      setIsDisposing(false)
    }
  }

  // Export CSV
  const handleExportCSV = () => {
    const headers = [
      'Batch No',
      'SKU',
      'Product Name',
      'Category',
      'Shed',
      'Bin Location',
      'Mfg Date',
      'Expiry Date',
      'Days Remaining',
      'Status',
      'Quantity',
      'Unit',
      'Unit Cost (INR)',
      'Total Value (INR)',
      'Quarantined',
      'Supplier',
    ]

    const rows = filteredList.map((x) => [
      x.batchNo,
      x.sku,
      `"${x.productName}"`,
      `"${x.category}"`,
      `"${x.shade}"`,
      x.location,
      x.mfgDate,
      x.expDate,
      x.daysRemaining,
      `"${x.status}"`,
      x.stockQty,
      x.unit,
      x.unitCost,
      x.totalRiskValue,
      x.quarantined ? 'YES' : 'NO',
      `"${x.supplier}"`,
    ])

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `Expiry_Risk_Report_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    triggerToast('Expiry audit register exported successfully as CSV.')
  }

  // Dropdown Categories
  const categoryOptions = [
    { value: 'ALL', label: 'All Categories' },
    { value: 'Food & Grains', label: 'Food & Grains' },
    { value: 'Chemicals & Paints', label: 'Chemicals & Paints' },
    { value: 'Medical & Healthcare', label: 'Medical & Healthcare' },
    { value: 'Industrial Supplies', label: 'Industrial Supplies' },
    { value: 'Electronics & Spares', label: 'Electronics & Spares' },
  ]

  const actionOptions = [
    { value: 'ALL', label: 'All Quarantine Status' },
    { value: 'QUARANTINED', label: 'Quarantined / Locked Only' },
    { value: 'AVAILABLE', label: 'Active In-Bin Only' },
  ]

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Toast notification banner */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-[9999] pointer-events-auto bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-800 flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-200 text-xs font-semibold">
          <div className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-slate-400 hover:text-white p-0.5 rounded-lg"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl shadow-xs border border-slate-200/80">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center font-bold">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Expiry & Near-Expiry Management
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                FEFO & Risk Control
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Monitor shelf-life, prevent commercial stock loss, enforce quarantine, and manage disposal write-offs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadExpiryData(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
            title="Refresh Expiry Registry from MongoDB"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin text-rose-600' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => printSpecificElement('#printable-expiry-report-table', 'Stock Expiry Risk Audit Register')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span>Print Audit Report</span>
          </button>
          <button
            type="button"
            onClick={() => setShowLogDisposalModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <Flame className="w-4 h-4" />
            <span>Write-Off / Disposal</span>
          </button>
        </div>
      </div>

      {/* 4 Dynamic Risk Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Expired Stock */}
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-rose-200/80 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Expired Batches</p>
            <h3 className="text-2xl font-black text-rose-600 leading-tight mt-0.5">
              {stats.expiredCount}
            </h3>
            <p className="text-[11px] text-rose-600 font-medium">
              Loss Qty: {stats.totalExpiredQty.toLocaleString()} Units
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center shrink-0">
            <AlertOctagon className="w-5 h-5" />
          </div>
        </div>

        {/* Critical Expiry (< 30 Days) */}
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-amber-200/80 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Critical (&lt; 30 Days)</p>
            <h3 className="text-2xl font-black text-amber-600 leading-tight mt-0.5">
              {stats.criticalCount}
            </h3>
            <p className="text-[11px] text-amber-700 font-medium">Priority clearance required</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        {/* Expiring Soon (31 - 60 Days) */}
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Expiring (31-60 Days)</p>
            <h3 className="text-2xl font-black text-slate-800 leading-tight mt-0.5">
              {stats.near60Count}
            </h3>
            <p className="text-[11px] text-indigo-600 font-medium">FEFO dispatch queue</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
            <RefreshCw className="w-5 h-5" />
          </div>
        </div>

        {/* Total At-Risk Inventory Value */}
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Total At-Risk Stock Units</p>
            <h3 className="text-2xl font-black text-slate-900 leading-tight mt-0.5 font-mono">
              {stats.atRiskQty.toLocaleString()} Units
            </h3>
            <p className="text-[11px] text-slate-500 font-medium">Batches expiring in &le; 60 days</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Main Full-Width Expiry Monitoring Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden">
        {/* Filter Tabs & Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3.5">
          {/* Status Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-semibold overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setActiveTab('ALL')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'ALL'
                    ? 'bg-white text-indigo-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Batches ({expiryList.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('EXPIRED')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'EXPIRED'
                    ? 'bg-white text-rose-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Expired ({stats.expiredCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('CRITICAL_30')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'CRITICAL_30'
                    ? 'bg-white text-amber-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                &lt; 30 Days ({stats.criticalCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('NEAR_60')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'NEAR_60'
                    ? 'bg-white text-indigo-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                31 - 60 Days ({stats.near60Count})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('MONITOR_90')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'MONITOR_90'
                    ? 'bg-white text-slate-800 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                61 - 90 Days ({stats.monitor90Count})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('HEALTHY')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'HEALTHY'
                    ? 'bg-white text-emerald-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Healthy ({stats.healthyCount})
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ALL')
                setFilterCategory('ALL')
                setFilterAction('ALL')
                setSearchQuery('')
              }}
              className="text-xs font-semibold text-slate-500 hover:text-indigo-600 flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          </div>

          {/* Search and Filters Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center text-xs">
            {/* Search Input */}
            <div className="lg:col-span-4 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search SKU, Product, Batch, Bin..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
              />
            </div>

            {/* Category Filter */}
            <div className="lg:col-span-3">
              <CustomSelect
                value={filterCategory}
                onChange={setFilterCategory}
                options={categoryOptions}
                zIndexClass="z-30"
              />
            </div>

            {/* Visible Calendar Range */}
            <div className="lg:col-span-3 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <input
                type="date"
                title="Filter Expiry From"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
                className="bg-transparent text-[11px] font-semibold text-slate-700 outline-none w-full"
              />
              <span className="text-slate-400">-</span>
              <input
                type="date"
                title="Filter Expiry To"
                value={filterDateTo}
                onChange={(e) => setFilterDateTo(e.target.value)}
                className="bg-transparent text-[11px] font-semibold text-slate-700 outline-none w-full"
              />
            </div>

            {/* Action / Quarantine Status Filter */}
            <div className="lg:col-span-2">
              <CustomSelect
                value={filterAction}
                onChange={setFilterAction}
                options={actionOptions}
                zIndexClass="z-30"
              />
            </div>
          </div>
        </div>

        {/* 100% Full-Width Expiry Table */}
        {loading ? (
          <DataLoader text="Loading Expiry Registry & Shelf-Life Tracker..." subtext="Auditing critical thresholds, FEFO prioritisation, and quarantine states..." size="md" />
        ) : (
        <div id="printable-expiry-report-table" className="overflow-x-auto w-full printable-area">
          <table className="w-full text-left text-xs divide-y divide-slate-200">
            <thead className="bg-slate-50/80 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4 min-w-[125px]">Batch / SKU</th>
                <th className="py-3.5 px-4 min-w-[220px]">Product Description</th>
                <th className="py-3.5 px-4 min-w-[140px]">Bin Location</th>
                <th className="py-3.5 px-4 min-w-[140px]">Expiry Date / ESL</th>
                <th className="py-3.5 px-4 text-center min-w-[120px]">Shelf-Life Status</th>
                <th className="py-3.5 px-4 text-right min-w-[120px]">Stock Quantity</th>
                <th className="py-3.5 px-4 text-right min-w-[120px]">FEFO Priority</th>
                <th className="py-3.5 px-4 text-center min-w-[110px]">Quarantine</th>
                <th className="py-3.5 px-4 text-center w-28">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan="9" className="py-12 text-center text-slate-400 text-xs">
                    <Clock className="w-8 h-8 mx-auto mb-2 text-slate-300 stroke-1" />
                    No stock batches matched the selected expiry filter criteria.
                  </td>
                </tr>
              ) : (
                filteredList.map((row) => {
                  const isExpired = row.daysRemaining <= 0
                  const isCritical = row.daysRemaining > 0 && row.daysRemaining <= 30
                  const isNear60 = row.daysRemaining > 30 && row.daysRemaining <= 60

                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-50/80 transition ${
                        row.quarantined ? 'bg-rose-50/30' : ''
                      }`}
                    >
                      {/* Batch & SKU */}
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-bold text-slate-900">{row.batchNo}</div>
                        <div className="text-[10px] text-slate-500 font-mono">{row.sku}</div>
                      </td>

                      {/* Product Name & Category */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 line-clamp-1">{row.productName}</div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <span>{row.category}</span>
                          <span>•</span>
                          <span className="text-slate-400">{row.supplier}</span>
                        </div>
                      </td>

                      {/* Bin Location */}
                      <td className="py-3.5 px-4">
                        <span className="inline-block px-2 py-0.5 bg-slate-100 text-slate-800 rounded font-mono text-[11px] font-bold border border-slate-200">
                          {row.location}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-0.5">{row.shade}</div>
                      </td>

                      {/* Expiry Date */}
                      <td className="py-3.5 px-4 font-mono font-semibold">
                        <span className={isExpired ? 'text-rose-700 font-bold' : isCritical ? 'text-amber-700 font-bold' : 'text-slate-800'}>
                          {row.expDate}
                        </span>
                        <div className="text-[10px] text-indigo-600 font-bold">{getEslInfo(row).eslText}</div>
                        <div className="text-[10px] text-slate-400">Mfg: {row.mfgDate}</div>
                      </td>

                      {/* Shelf Life Status Badge */}
                      <td className="py-3.5 px-4 text-center">
                        {isExpired ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                            <AlertOctagon className="w-3 h-3" />
                            <span>EXPIRED ({Math.abs(row.daysRemaining)}d ago)</span>
                          </span>
                        ) : isCritical ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            <AlertTriangle className="w-3 h-3" />
                            <span>CRITICAL ({row.daysRemaining}d left)</span>
                          </span>
                        ) : isNear60 ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <Clock className="w-3 h-3" />
                            <span>FEFO PRIORITY ({row.daysRemaining}d)</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>HEALTHY ({row.daysRemaining}d)</span>
                          </span>
                        )}
                      </td>

                      {/* Stock Quantity */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="font-mono font-bold text-slate-900">
                          {row.stockQty.toLocaleString()} {row.unit}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {row.packQty} {row.packUnit}
                        </div>
                      </td>

                      {/* FEFO Priority */}
                      <td className="py-3.5 px-4 text-right">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          isExpired ? 'bg-rose-100 text-rose-700' : isCritical ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {isExpired ? 'Expired Stock' : isCritical ? 'High Priority' : 'Normal Queue'}
                        </span>
                        <div className="text-[10px] text-slate-400 font-normal">{row.daysRemaining <= 0 ? '0 days remaining' : `${row.daysRemaining} days left`}</div>
                      </td>

                      {/* Quarantine Switch */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleQuarantine(row)}
                          disabled={isTogglingQuarantine}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 ${
                            row.quarantined
                              ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                          }`}
                          title={row.quarantined ? 'Click to Unlock from Quarantine' : 'Click to Lock in Quarantine'}
                        >
                          <ShieldAlert className="w-3 h-3" />
                          <span>{row.quarantined ? 'LOCKED' : 'Active'}</span>
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowDetailModal(row)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 border border-slate-200 transition cursor-pointer"
                            title="View Expiry Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowDetailModal(row)
                              setTimeout(() => {
                                printSpecificElement('#printable-expiry-batch-slip', `Expiry Audit - ${row.batchNo}`)
                              }, 300)
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 border border-slate-200 transition cursor-pointer"
                            title="Print Batch Expiry Slip"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        )}

        {/* Footer info summary */}
        <div className="p-4 bg-slate-50/80 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 font-medium">
          <div>
            Showing <strong>{filteredList.length}</strong> of <strong>{expiryList.length}</strong> inventory batches
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Expired: {stats.expiredCount}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Critical: {stats.criticalCount}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Healthy: {stats.healthyCount}
            </span>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL 1: BATCH EXPIRY DETAIL & AUDIT SLIP                 */}
      {/* ========================================================= */}
      {showDetailModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-4 sm:p-6 max-h-[90dvh] overflow-y-auto no-scrollbar shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center font-bold">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Batch Expiry &amp; Risk Clearance Slip</h3>
                  <p className="text-[11px] text-slate-500 font-mono">BATCH: {showDetailModal.batchNo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailModal(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Printable Slip Layout */}
            <div id="printable-expiry-batch-slip" className="printable-area border border-slate-300 rounded-xl p-5 bg-white space-y-4 text-xs">
              <div className="flex items-start justify-between border-b pb-3 border-slate-200 gap-3">
                <div>
                  <h2 className="text-sm font-black text-slate-900 uppercase">SMARTDEPOT CONTROL</h2>
                  <p className="text-[11px] text-slate-500">Stock Expiry Risk &amp; Quarantine Audit Voucher</p>
                  <p className="text-[10px] text-slate-400 font-mono mt-0.5">Voucher: EXP-AUD-{showDetailModal.batchNo}</p>
                </div>
                <div className="flex items-center gap-3">
                  {detailQrUrl && (
                    <img src={detailQrUrl} alt="Inspection QR" className="w-14 h-14 rounded border border-slate-300 p-0.5 bg-white shrink-0" />
                  )}
                  <span
                    className={`inline-block px-3 py-1 rounded-full text-xs font-bold border shrink-0 ${
                      showDetailModal.daysRemaining <= 0
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : showDetailModal.daysRemaining <= 30
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {showDetailModal.status}
                  </span>
                </div>
              </div>

              {/* 2-Column Summary */}
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-[11px]">
                <div>
                  <span className="text-slate-500 block">Product:</span>
                  <strong className="text-slate-900">{showDetailModal.productName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">SKU Code:</span>
                  <strong className="font-mono text-slate-900">{showDetailModal.sku}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Category:</span>
                  <span className="text-slate-800 font-semibold">{showDetailModal.category}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Allocated Location:</span>
                  <span className="font-mono font-bold text-indigo-700">{showDetailModal.location}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Manufacturing Date:</span>
                  <span className="font-mono text-slate-700">{showDetailModal.mfgDate}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Expiry Date / ESL:</span>
                  <span className="font-mono font-bold text-rose-700">{showDetailModal.expDate}</span>
                  <span className="ml-1.5 text-[10px] text-indigo-700 font-semibold font-sans">({getEslInfo(showDetailModal).eslText})</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Quantity in Bin:</span>
                  <span className="font-mono font-bold text-slate-900">{showDetailModal.stockQty} {showDetailModal.unit}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Risk Status:</span>
                  <span className={`font-mono font-bold ${showDetailModal.daysRemaining <= 0 ? 'text-rose-700' : 'text-amber-700'}`}>
                    {showDetailModal.daysRemaining <= 0 ? 'EXPIRED (Action Required)' : `${showDetailModal.daysRemaining} Days to Expiry`}
                  </span>
                </div>
              </div>

              {/* Recommended Action Box */}
              <div className="p-3 bg-indigo-50/80 rounded-xl border border-indigo-100">
                <span className="text-[10px] font-bold uppercase text-indigo-900 block">Warehouse System Recommendation:</span>
                <p className="text-xs font-semibold text-indigo-950 mt-0.5">{showDetailModal.recommendedAction}</p>
              </div>

              {/* Signatures */}
              <div className="pt-4 grid grid-cols-2 gap-4 text-center text-xs border-t border-slate-200">
                <div className="border-t border-dashed border-slate-300 pt-2">
                  <p className="font-bold text-slate-800">Quality &amp; Lab Lead</p>
                  <p className="text-[10px] text-slate-400">Audited &amp; Categorized</p>
                </div>
                <div className="border-t border-dashed border-slate-300 pt-2">
                  <p className="font-bold text-slate-800">Warehouse Manager</p>
                  <p className="text-[10px] text-slate-400">Authorized Disposition</p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDetailModal(null)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => printSpecificElement('#printable-expiry-batch-slip', `Expiry Audit - ${showDetailModal.batchNo}`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition"
              >
                <Printer className="w-4 h-4" />
                <span>Print Official Slip</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 2: WRITE-OFF & DISPOSAL AUTHORIZATION MODAL          */}
      {/* ========================================================= */}
      {showLogDisposalModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 max-h-[90dvh] overflow-y-auto no-scrollbar shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center font-bold">
                  <Flame className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Authorize Stock Write-Off / Disposal</h3>
                  <p className="text-[11px] text-slate-500">Record scrap / hazardous discard for expired lots</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLogDisposalModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDisposeSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Expired / Critical Batch *</label>
                <CustomSelect
                  value={formBatchId}
                  onChange={(val) => setFormBatchId(val)}
                  options={disposalBatchOptions}
                  placeholder="-- Search & Choose Batch to Scrap / Write Off --"
                  zIndexClass="z-30"
                />

                {formBatchId && (() => {
                  const sel = expiryList.find((x) => x.id === parseInt(formBatchId))
                  if (!sel) return null
                  const isZero = !sel.stockQty || sel.stockQty <= 0

                  if (isZero) {
                    return (
                      <div className="mt-2 text-[11px] font-bold text-rose-700 bg-rose-50 p-2.5 rounded-lg border border-rose-200 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          <span>Out of Stock: Cannot write off 0 stock.</span>
                        </span>
                        <span className="font-mono bg-rose-100 text-rose-800 px-2 py-0.5 rounded font-black">0 {sel.unit}</span>
                      </div>
                    )
                  }

                  return (
                    <div className="mt-2 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-md border border-emerald-200/80 flex items-center justify-between">
                      <span>Available Physical Inventory to Write Off:</span>
                      <span className="font-mono">{sel.stockQty?.toLocaleString()} {sel.unit}</span>
                    </div>
                  )
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Disposal Action Type</label>
                  <CustomSelect
                    value={formActionType}
                    onChange={(val) => setFormActionType(val)}
                    options={[
                      { value: 'Write-Off & Disposal', label: 'Write-Off & Physical Scrapping' },
                      { value: 'Return to Vendor (RTV)', label: 'Return to Vendor (RTV)' },
                      { value: 'Hazardous Chemical Incineration', label: 'Hazardous Chemical Incineration' },
                      { value: 'Discount Clearance Sale', label: 'Heavy Discount Clearance Sale' },
                    ]}
                    placeholder="Disposal Action Type"
                    zIndexClass="z-20"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Authorized Location</label>
                  <input
                    type="text"
                    value={formDisposalLocation}
                    onChange={(e) => setFormDisposalLocation(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Authorizer Sign-Off</label>
                <input
                  type="text"
                  value={formApprovedBy}
                  onChange={(e) => setFormApprovedBy(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Disposal Reason / Incident Notes *</label>
                <textarea
                  rows="3"
                  placeholder="e.g. Chemical expired beyond usable shelf life, container degradation observed during QA inspection."
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 focus:bg-white"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowLogDisposalModal(false)}
                  disabled={isDisposing}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                {(() => {
                  const sel = expiryList.find((x) => x.id === parseInt(formBatchId))
                  const isBlocked = !sel || !sel.stockQty || sel.stockQty <= 0

                  return (
                    <button
                      type="submit"
                      disabled={isDisposing || isBlocked}
                      className="inline-flex items-center gap-1.5 px-5 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
                    >
                      {isDisposing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {isDisposing
                          ? 'Writing Off & Deducting...'
                          : isBlocked && formBatchId
                          ? 'Out of Stock (Blocked)'
                          : 'Confirm & Write Off'}
                      </span>
                    </button>
                  )
                })()}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
