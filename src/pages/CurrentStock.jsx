import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { printSpecificElement } from '../utils/printHelper'
import { getEslInfo } from '../utils/eslHelper'
import { formatDualUnits } from '../utils/unitHelper'

const API = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/api\/?$/, '')

import {
  X,
  Package,
  Layers,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  Download,
  Printer,
  Plus,
  Search,
  Eye,
  RotateCcw,
  Warehouse,
  ChevronDown,
  Check,
  Trash2,
  RefreshCw,
  Loader2,
} from 'lucide-react'
import DataLoader from '../components/common/DataLoader'
import CustomSelect from '../components/common/SearchableSelect'

// Fallback shades
const DEFAULT_shadeS = [
  { id: 'SH-01', name: 'Shed 1: Grains & Bulk Pulses', category: 'Grains & Pulses', baseUnit: 'Kg', packUnit: 'Bags (50kg)', unitsPerPack: 50 },
  { id: 'SH-02', name: 'Shed 2: Edible Oils & Liquids', category: 'Edible Oils', baseUnit: 'Ltr', packUnit: 'Tins (15L)', unitsPerPack: 15 },
  { id: 'SH-03', name: 'Shed 3: Packaged Food & FMCG', category: 'Packaged FMCG', baseUnit: 'Pieces', packUnit: 'Gatta (Cartons)', unitsPerPack: 6 },
  { id: 'SH-04', name: 'Shed 4: Packaging Materials & Cartons', category: 'Packaging Materials', baseUnit: 'Cartons', packUnit: 'Bundles', unitsPerPack: 25 },
  { id: 'SH-05', name: 'Shed 5: Chemicals & Hygiene', category: 'Chemicals & Hygiene', baseUnit: 'Ltr', packUnit: 'Barrels (200L)', unitsPerPack: 200 },
  { id: 'SH-06', name: 'Shed 6: Spares & General Goods', category: 'Spares & General', baseUnit: 'Nos', packUnit: 'Crates', unitsPerPack: 10 },
]

export default function CurrentStock() {
  // Toast notifications state
  const [toastMessage, setToastMessage] = useState(null)
  const triggerToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3500)
  }

  // Loading states
  const [loading, setLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState(null)

  // shades from database
  const [shadesList, setshadesList] = useState(DEFAULT_shadeS)

  // Filter toolbar state
  const [filtershade, setFiltershade] = useState('ALL')
  const [filterCategory, setFilterCategory] = useState('ALL')
  const [filterLabStatus, setFilterLabStatus] = useState('ALL')
  const [filterStockLevel, setFilterStockLevel] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const perPage = 8

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false)
  const [showDetailsModal, setShowDetailsModal] = useState(null)
  const [showQrModal, setShowQrModal] = useState(null)
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')

  // Generate dynamic 2D QR Code data URL when QR sticker modal opens
  useEffect(() => {
    if (showQrModal) {
      const payload = JSON.stringify({
        product: showQrModal.productName,
        sku: showQrModal.sku,
        batchNo: showQrModal.batchNo,
        location: showQrModal.location,
        quantity: showQrModal.packsCount || 1,
        packUnit: showQrModal.packUnit || 'Bag',
        expiryDate: showQrModal.expiryDate,
        baseQty: showQrModal.availableQty,
        baseUnit: showQrModal.baseUnit || 'Kg',
        status: showQrModal.labStatus || 'Passed',
      })
      QRCode.toDataURL(payload, { width: 240, margin: 1, errorCorrectionLevel: 'M' })
        .then((url) => setQrCodeDataUrl(url))
        .catch(() => setQrCodeDataUrl(''))
    } else {
      setQrCodeDataUrl('')
    }
  }, [showQrModal])

  // Add Stock Form State
  const [newStock, setNewStock] = useState({
    productName: '',
    sku: '',
    category: 'Grains & Pulses',
    batchNo: '',
    shadeId: 'SH-01',
    row: 'R01',
    col: 'C01',
    baseUnit: 'Kg',
    packUnit: 'Bags',
    unitsPerPack: 50,
    packsCount: 20,
    availableQty: 1000,
    expiryDate: '2027-12-31',
    labStatus: 'Passed',
    reorderLevel: 100,
  })

  // Stock List Table Data (Loaded dynamically from database)
  const [stockData, setStockData] = useState([])

  // Normalize Shed Codes (e.g. SH01 -> SH-01, SH-01 -> SH-01)
  const normalizeshade = (code) => {
    if (!code) return 'SH-01'
    const clean = code.toUpperCase().replace(/\s+/g, '')
    const match = clean.match(/SH-?\d{1,2}/)
    if (match) {
      const num = match[0].replace('SH', '').replace('-', '')
      return `SH-${num.padStart(2, '0')}`
    }
    return code
  }

  // Fetch shades from MongoDB
  const fetchshades = useCallback(() => {
    fetch(`${API}/api/shade`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          const mapped = data.map((s) => ({
            id: s.code || normalizeshade(s.name),
            name: s.name,
            category: s.type || 'General Goods',
            baseUnit: s.baseUnit || 'Kg',
            packUnit: s.packUnit || 'Packs',
            unitsPerPack: s.unitsPerPack || 1,
          }))
          setshadesList(mapped)
        }
      })
      .catch(() => {})
  }, [])

  // Fetch Products from MongoDB
  const fetchProducts = useCallback(() => {
    setLoading(true)
    fetch(`${API}/api/product`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          const mapped = data.map((p, idx) => {
            const normalizedshade = normalizeshade(p.shadeId || p.storageZone)
            const rowVal = p.row || 'R01'
            const colVal = p.col || 'C01'
            const binLoc = p.binLocation || `${normalizedshade}-${rowVal}-${colVal}`
            const currentStock = Number(p.currentStock) || 0
            const maxU = p.maxUnit || p.outerPackaging || 'Carton'
            const minU = p.minUnit || p.baseUnit || 'Packet'
            const packSize = Number(p.conversionRatio) || Number(p.packSize) || 1
            const reorderLevel = Number(p.reorderLevel) || 50
            const dual = formatDualUnits(currentStock, packSize, maxU, minU)
            const packsCount = dual.fullPacks
            const reservedQty = Number(p.reservedQty) || 0

            let status = 'In Stock'
            if (currentStock === 0) status = 'Out of Stock'
            else if (currentStock <= reorderLevel) status = 'Low Stock'

            const eslInfo = getEslInfo(p)

            return {
              id: p._id || idx + 1,
              _id: p._id,
              productName: p.name,
              sku: p.sku || `PRD-${idx + 1}`,
              batchNo: p.batchNo || '—',
              category: p.category || 'General Goods',
              shadeId: normalizedshade,
              shadeName: p.storageZone || `Shed ${normalizedshade}`,
              row: rowVal,
              col: colVal,
              location: binLoc,
              baseUnit: minU,
              minUnit: minU,
              packUnit: maxU,
              maxUnit: maxU,
              unitsPerPack: packSize,
              packsCount: packsCount,
              looseCount: dual.looseQty,
              dualBreakdown: dual.breakdownText,
              dualSummary: dual.summaryText,
              availableQty: currentStock,
              reservedQty: reservedQty,
              totalQty: currentStock + reservedQty,
              labStatus: p.labStatus || 'Pending QC',
              labCertNo: p.labCertNo || (p.labStatus === 'Passed' ? 'CERTIFIED' : 'Pending QC'),
              expiryDate: eslInfo.expiryFormatted,
              mfgDate: eslInfo.mfgFormatted,
              eslText: eslInfo.eslText,
              eslStatus: eslInfo.status,
              eslBadgeColor: eslInfo.badgeColor,
              status: status,
              reorderLevel: reorderLevel,
              raw: p,
            }
          })
          setStockData(mapped)
        } else {
          setStockData([])
        }
      })
      .catch((err) => {
        console.error('Failed to load products:', err)
        setStockData([])
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    fetchshades()
    fetchProducts()
  }, [fetchshades, fetchProducts])

  // Dynamic Category options derived from active database records
  const categoryOptions = useMemo(() => {
    const cats = Array.from(new Set(stockData.map((item) => item.category).filter(Boolean))).sort()
    return [
      { value: 'ALL', label: 'All Categories' },
      ...cats.map((c) => ({ value: c, label: c })),
    ]
  }, [stockData])

  // Filtered Stock Items
  const filteredStock = useMemo(() => {
    return stockData.filter((item) => {
      if (filtershade !== 'ALL' && item.shadeId !== filtershade) return false
      if (filterCategory !== 'ALL' && item.category !== filterCategory) return false
      if (filterLabStatus !== 'ALL' && item.labStatus !== filterLabStatus) return false
      if (filterStockLevel === 'Low Stock' && item.status !== 'Low Stock') return false
      if (filterStockLevel === 'In Stock' && item.status !== 'In Stock') return false
      if (filterStockLevel === 'Out of Stock' && item.status !== 'Out of Stock') return false

      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase()
        return (
          item.productName.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.batchNo.toLowerCase().includes(q) ||
          item.location.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [stockData, filtershade, filterCategory, filterLabStatus, filterStockLevel, searchQuery])

  // Paginated List
  const totalPages = Math.max(1, Math.ceil(filteredStock.length / perPage))
  const paginatedStock = filteredStock.slice((currentPage - 1) * perPage, currentPage * perPage)

  // Dynamic KPI Aggregates
  const stats = useMemo(() => {
    const totalBaseUnits = stockData.reduce((sum, i) => sum + i.availableQty, 0)
    const totalPacks = stockData.reduce((sum, i) => sum + i.packsCount, 0)
    const labPassedUnits = stockData
      .filter((i) => i.labStatus === 'Passed')
      .reduce((sum, i) => sum + i.availableQty, 0)
    const lowStockCount = stockData.filter((i) => i.status === 'Low Stock' || i.status === 'Out of Stock').length
    const clearancePct = totalBaseUnits > 0 ? Math.round((labPassedUnits / totalBaseUnits) * 100) : 0
    return { totalBaseUnits, totalPacks, labPassedUnits, lowStockCount, clearancePct }
  }, [stockData])

  // Handle Add Stock Submit — 100% PERSISTED TO BACKEND MONGODB
  const handleAddStockSubmit = async (e) => {
    e.preventDefault()
    if (!newStock.productName || !newStock.sku || !newStock.batchNo) {
      triggerToast('Please complete all required fields.')
      return
    }

    const computedBase = (Number(newStock.packsCount) || 0) * (Number(newStock.unitsPerPack) || 1)
    const matchedshade = shadesList.find((s) => s.id === newStock.shadeId)
    const locCode = `${newStock.shadeId}-${newStock.row}-${newStock.col}`

    const payload = {
      name: newStock.productName.trim(),
      sku: newStock.sku.trim().toUpperCase(),
      category: newStock.category || matchedshade?.category || 'General Goods',
      baseUnit: newStock.baseUnit.trim(),
      outerPackaging: newStock.packUnit.trim(),
      packSize: Number(newStock.unitsPerPack) || 1,
      currentStock: computedBase,
      storageZone: matchedshade?.name || `Shed ${newStock.shadeId}`,
      shadeId: newStock.shadeId,
      row: newStock.row.trim().toUpperCase(),
      col: newStock.col.trim().toUpperCase(),
      binLocation: locCode,
      batchNo: newStock.batchNo.trim().toUpperCase(),
      expiryDate: newStock.expiryDate.trim(),
      labStatus: newStock.labStatus,
      reorderLevel: Number(newStock.reorderLevel) || 100,
      status: computedBase > 0 ? (computedBase <= (Number(newStock.reorderLevel) || 100) ? 'Low Stock' : 'Active') : 'Out of Stock',
    }

    try {
      setIsSubmitting(true)
      const res = await fetch(`${API}/api/product`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const errorData = await res.json()
        throw new Error(errorData.message || 'Failed to add product to database')
      }

      const savedProduct = await res.json()

      const newEntry = {
        id: savedProduct._id,
        _id: savedProduct._id,
        productName: savedProduct.name,
        sku: savedProduct.sku,
        batchNo: savedProduct.batchNo || payload.batchNo,
        category: savedProduct.category,
        shadeId: savedProduct.shadeId || payload.shadeId,
        shadeName: savedProduct.storageZone || payload.storageZone,
        row: savedProduct.row || payload.row,
        col: savedProduct.col || payload.col,
        location: savedProduct.binLocation || locCode,
        baseUnit: savedProduct.baseUnit,
        packUnit: savedProduct.outerPackaging,
        unitsPerPack: savedProduct.packSize,
        packsCount: Math.ceil(savedProduct.currentStock / savedProduct.packSize),
        availableQty: savedProduct.currentStock,
        reservedQty: 0,
        totalQty: savedProduct.currentStock,
        labStatus: savedProduct.labStatus || payload.labStatus,
        labCertNo: savedProduct.labCertNo || `COA-2026-${Date.now().toString().slice(-4)}`,
        expiryDate: savedProduct.expiryDate || payload.expiryDate,
        status: savedProduct.currentStock > (savedProduct.reorderLevel || 100) ? 'In Stock' : (savedProduct.currentStock > 0 ? 'Low Stock' : 'Out of Stock'),
        reorderLevel: savedProduct.reorderLevel || 100,
        raw: savedProduct,
      }

      setStockData((prev) => [newEntry, ...prev])
      setShowAddModal(false)
      triggerToast(`Saved: ${computedBase} ${newEntry.baseUnit} of ${newEntry.productName} in database.`)
      // Reset form
      setNewStock({
        productName: '',
        sku: '',
        category: 'Grains & Pulses',
        batchNo: '',
        shadeId: 'SH-01',
        row: 'R01',
        col: 'C01',
        baseUnit: 'Kg',
        packUnit: 'Bags',
        unitsPerPack: 50,
        packsCount: 20,
        availableQty: 1000,
        expiryDate: '2027-12-31',
        labStatus: 'Passed',
        reorderLevel: 100,
      })
    } catch (err) {
      console.error(err)
      triggerToast(err.message || 'Error saving to database')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Handle Delete Stock Item — 100% PERSISTED TO BACKEND MONGODB
  const handleDeleteStockItem = async (row) => {
    if (!row._id) {
      triggerToast('Item cannot be deleted (invalid ID)')
      return
    }

    if (!window.confirm(`Are you sure you want to delete "${row.productName}" (${row.sku}) from the database?`)) {
      return
    }

    try {
      setDeletingId(row._id)
      const res = await fetch(`${API}/api/product/${row._id}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        throw new Error('Failed to delete product from database')
      }

      setStockData((prev) => prev.filter((item) => item._id !== row._id))
      triggerToast(`Deleted ${row.productName} from database.`)
      if (showDetailsModal?._id === row._id) setShowDetailsModal(null)
      if (showQrModal?._id === row._id) setShowQrModal(null)
    } catch (err) {
      console.error(err)
      triggerToast(err.message || 'Error deleting product')
    } finally {
      setDeletingId(null)
    }
  }

  // Export CSV
  const handleExportCSV = () => {
    const headers = [
      '#',
      'Product Name',
      'SKU',
      'Batch No',
      'Category',
      'Shed',
      'Storage Bin',
      'Base Unit Stock',
      'Base Unit',
      'Packaging Packs',
      'Pack Unit',
      'Units Per Pack',
      'Lab Status',
      'Lab Certificate',
      'Expiry Date',
      'Status',
    ]
    const rows = filteredStock.map((row, idx) => [
      idx + 1,
      `"${row.productName}"`,
      row.sku,
      row.batchNo,
      `"${row.category}"`,
      `"${row.shadeName}"`,
      row.location,
      row.availableQty,
      row.baseUnit,
      row.packsCount,
      `"${row.packUnit}"`,
      row.unitsPerPack,
      row.labStatus,
      row.labCertNo,
      row.expiryDate,
      row.status,
    ])
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `Current_Stock_Inventory_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    triggerToast('Current Stock Inventory exported to CSV.')
  }

  const labStatusOptions = [
    { value: 'ALL', label: 'All Lab Status' },
    { value: 'Passed', label: 'Lab Clearance Passed' },
    { value: 'Under Testing', label: 'Under QC Testing' },
  ]

  const stockLevelOptions = [
    { value: 'ALL', label: 'All Stock Levels' },
    { value: 'In Stock', label: 'Optimal In Stock' },
    { value: 'Low Stock', label: 'Low Stock Alerts' },
    { value: 'Out of Stock', label: 'Out of Stock (Zero)' },
  ]

  return (
    <div className="space-y-5 pb-12">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-[9999] pointer-events-auto bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold animate-bounce border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Page Header Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs shrink-0 mt-0.5 sm:mt-0">
            <Package className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-800 tracking-tight leading-tight">Current Stock Registry</h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                Live DB Sync
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5 leading-relaxed">
              Real-time MongoDB stock balances, dynamic batch tracking, bin allocations, and lab clearance status.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={fetchProducts}
            disabled={loading}
            className="flex-1 sm:flex-none justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
            title="Refresh from Database"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            <span>Refresh</span>
          </button>

          <Link
            to="/location-master"
            className="flex-1 sm:flex-none justify-center inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition"
          >
            <Warehouse className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>2D Bin Matrix</span>
          </Link>

          <button
            type="button"
            onClick={handleExportCSV}
            className="flex-1 sm:flex-none justify-center inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="w-full sm:w-auto justify-center inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Stock Item</span>
          </button>
        </div>
      </div>

      {/* 4 Dynamic KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        <div className="bg-white rounded-2xl p-3.5 sm:p-4 shadow-xs border border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3.5">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
            <Package className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">Total Base Units</p>
            <h3 className="text-base sm:text-xl font-extrabold text-slate-800 tracking-tight leading-tight mt-0.5 whitespace-nowrap">
              {stats.totalBaseUnits.toLocaleString()}
            </h3>
            <p className="text-[10px] sm:text-[11px] text-indigo-600 font-medium mt-0.5 truncate sm:whitespace-normal">Across {stockData.length} active inventory items</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-3.5 sm:p-4 shadow-xs border border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3.5">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">Packaging Packs</p>
            <h3 className="text-base sm:text-xl font-extrabold text-slate-800 tracking-tight leading-tight mt-0.5 whitespace-nowrap">
              {stats.totalPacks.toLocaleString()} Packs
            </h3>
            <p className="text-[10px] sm:text-[11px] text-emerald-600 font-medium mt-0.5 truncate sm:whitespace-normal">Physical handling warehouse units</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-3.5 sm:p-4 shadow-xs border border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3.5">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">Lab Approved Stock</p>
            <h3 className="text-base sm:text-xl font-extrabold text-slate-800 tracking-tight leading-tight mt-0.5 whitespace-nowrap">
              {stats.clearancePct}% Cleared
            </h3>
            <p className="text-[10px] sm:text-[11px] text-blue-600 font-medium mt-0.5 truncate sm:whitespace-normal">{stats.labPassedUnits.toLocaleString()} units ready for dispatch</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-3.5 sm:p-4 shadow-xs border border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3.5">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">Reorder Level Alerts</p>
            <h3 className="text-base sm:text-xl font-extrabold text-slate-800 tracking-tight leading-tight mt-0.5 whitespace-nowrap">
              {stats.lowStockCount} Items
            </h3>
            <p className="text-[10px] sm:text-[11px] text-amber-600 font-medium mt-0.5 truncate sm:whitespace-normal">Stock at or below reorder threshold</p>
          </div>
        </div>
      </div>

      {/* Dynamic Dedicated Sheds Switcher Tabs from MongoDB */}
      <div className="bg-white rounded-2xl p-3 shadow-xs border border-slate-200/80">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setFiltershade('ALL')
              setCurrentPage(1)
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 ${
              filtershade === 'ALL'
                ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-600/20'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <span>All Sheds</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${filtershade === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {stockData.length}
            </span>
          </button>
          {shadesList.map((s) => {
            const isActive = filtershade === s.id
            const count = stockData.filter((i) => i.shadeId === s.id).length
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setFiltershade(s.id)
                  setCurrentPage(1)
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-600/20'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                <span className="font-mono">{s.id}:</span>
                <span>{s.category}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 100% Full-Width Master Inventory Register Card */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden">
        {/* Table Filter Toolbar */}
        <div className="p-5 border-b border-slate-100 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Package className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-800">Master Stock Registry</h2>
                <p className="text-[11px] text-slate-500">Live MongoDB balances, batch numbers, and exact bin coordinates.</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs bg-indigo-50 text-indigo-700 font-bold px-3 py-1 rounded-full border border-indigo-200/60">
                {filteredStock.length} Items Found
              </span>
              {(searchQuery || filtershade !== 'ALL' || filterCategory !== 'ALL' || filterLabStatus !== 'ALL' || filterStockLevel !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltershade('ALL')
                    setFilterCategory('ALL')
                    setFilterLabStatus('ALL')
                    setFilterStockLevel('ALL')
                    setSearchQuery('')
                    setCurrentPage(1)
                    triggerToast('Filters reset to default.')
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3 text-slate-400" />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>
          </div>

          {/* Main Keyword Search Bar */}
          <div className="relative w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setCurrentPage(1)
              }}
              placeholder="Search product name, SKU code, batch number, or bin coordinate..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded-full cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 4 Dynamic Filter Dropdowns in Spacious Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                Category
              </label>
              <CustomSelect
                value={filterCategory}
                onChange={(val) => {
                  setFilterCategory(val)
                  setCurrentPage(1)
                }}
                options={categoryOptions}
                placeholder="All Categories"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                Lab Clearance Status
              </label>
              <CustomSelect
                value={filterLabStatus}
                onChange={(val) => {
                  setFilterLabStatus(val)
                  setCurrentPage(1)
                }}
                options={labStatusOptions}
                placeholder="All Lab Status"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                Stock Availability
              </label>
              <CustomSelect
                value={filterStockLevel}
                onChange={(val) => {
                  setFilterStockLevel(val)
                  setCurrentPage(1)
                }}
                options={stockLevelOptions}
                placeholder="Stock Level"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                Warehouse Shed
              </label>
              <CustomSelect
                value={filtershade}
                onChange={(val) => {
                  setFiltershade(val)
                  setCurrentPage(1)
                }}
                options={[
                  { value: 'ALL', label: 'All Sheds' },
                  ...shadesList.map((s) => ({ value: s.id, label: `${s.id}: ${s.name || s.category}` })),
                ]}
                placeholder="All Sheds"
              />
            </div>
          </div>
        </div>

        {/* Master Stock Table */}
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200/80 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4 text-center w-32">Actions</th>
                <th className="py-3 px-4 w-12 text-center">#</th>
                <th className="py-3 px-4 min-w-[200px]">Product &amp; SKU</th>
                <th className="py-3 px-4 min-w-[150px]">Storage Bin &amp; Shed</th>
                <th className="py-3 px-4 min-w-[130px]">Batch No</th>
                <th className="py-3 px-4 min-w-[130px] text-right">Available Stock</th>
                <th className="py-3 px-4 min-w-[140px] text-right">Packaging Packs</th>
                <th className="py-3 px-4 min-w-[120px] text-center">Lab QC Status</th>
                <th className="py-3 px-4 min-w-[130px]">Expiry Date / ESL</th>
                <th className="py-3 px-4 min-w-[100px] text-center">Stock Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="10" className="py-8">
                    <DataLoader
                      text="Loading Live Inventory & Stock Ledger..."
                      subtext="Syncing SKUs, shed balances, and batch quantities..."
                      size="md"
                    />
                  </td>
                </tr>
              ) : paginatedStock.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-14 text-center text-slate-400">
                    <div className="max-w-md mx-auto flex flex-col items-center">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3 border border-indigo-100 shadow-2xs">
                        <Package className="w-6 h-6" />
                      </div>
                      <p className="font-bold text-slate-800 text-sm">No Active Inventory in Warehouse</p>
                      <p className="text-xs text-slate-500 mt-1 max-w-sm">
                        Products enter warehouse stock once Goods Receiving (GRN) is completed and Lab Testing QA is processed.
                      </p>
                      <div className="flex items-center gap-2 mt-4">
                        <Link
                          to="/goods-receiving"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Inward GRN</span>
                        </Link>
                        <Link
                          to="/lab-testing"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition"
                        >
                          <span>Lab Testing</span>
                        </Link>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedStock.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-indigo-50/20 transition">
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowDetailsModal(row)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                          title="View Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowQrModal(row)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                          title="Print QR Sticker"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center text-slate-400 font-bold">
                      {(currentPage - 1) * perPage + idx + 1}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{row.productName}</div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {row.sku} • <span className="text-slate-500 font-sans">{row.category}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200/60 text-[11px]">
                        {row.location}
                      </span>
                      <div className="text-[10px] text-slate-500 mt-1 truncate max-w-[150px]">
                        {row.shadeName}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-700">
                      {row.batchNo}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div>
                        <span className="font-mono font-black text-slate-900 text-xs">
                          {row.availableQty.toLocaleString()}
                        </span>
                        <span className="text-[11px] text-slate-500 ml-1">{row.baseUnit}</span>
                      </div>
                      <div className="text-[10px] text-indigo-600 font-semibold font-mono mt-0.5">
                        {row.dualBreakdown}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <span className="font-bold text-slate-800">
                        1 {row.maxUnit} = {row.unitsPerPack} {row.minUnit}s
                      </span>
                      <div className="text-[10px] text-slate-400">
                        {row.packsCount} Full {row.maxUnit}s{row.looseCount > 0 ? ` + ${row.looseCount} Loose` : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          row.labStatus === 'Passed'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {row.labStatus === 'Passed' ? '✓ Passed' : row.labStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px]">
                      <div className="font-bold text-slate-800">{row.expiryDate}</div>
                      <div className="text-[10px] text-emerald-600 font-semibold">{row.eslText}</div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          row.status === 'In Stock'
                            ? 'bg-slate-100 text-slate-700'
                            : row.status === 'Low Stock'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200 font-black'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Table Pagination Footer */}
        <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-800">{filteredStock.length === 0 ? 0 : (currentPage - 1) * perPage + 1}</span> to{' '}
            <span className="font-semibold text-slate-800">{Math.min(currentPage * perPage, filteredStock.length)}</span> of{' '}
            <span className="font-semibold text-slate-800">{filteredStock.length}</span> results
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Previous
            </button>
            <span className="px-3 py-1.5 text-slate-700 font-bold">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* MODAL 1: ADD STOCK ITEM — PERSISTENT DB CREATION */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Add Stock Item (Live DB)</h3>
                  <p className="text-[11px] text-slate-500">Record item directly in MongoDB with dynamic dual-unit conversion.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddStockSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Product Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Basmati Rice (50kg Bags)"
                    value={newStock.productName}
                    onChange={(e) => setNewStock({ ...newStock, productName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">SKU Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. PRD-RIC-999"
                    value={newStock.sku}
                    onChange={(e) => setNewStock({ ...newStock, sku: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Category *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Grains & Pulses"
                    value={newStock.category}
                    onChange={(e) => setNewStock({ ...newStock, category: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Batch Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BT-2026-GRN-101"
                    value={newStock.batchNo}
                    onChange={(e) => setNewStock({ ...newStock, batchNo: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={newStock.expiryDate}
                    onChange={(e) => setNewStock({ ...newStock, expiryDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Lab QC Status</label>
                  <CustomSelect
                    value={newStock.labStatus}
                    onChange={(val) => setNewStock({ ...newStock, labStatus: val })}
                    options={[
                      { value: 'Passed', label: 'Passed (Clearance Certified)' },
                      { value: 'Under Testing', label: 'Under QC Testing' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Target Shed</label>
                  <CustomSelect
                    value={newStock.shadeId}
                    onChange={(val) => {
                      const matched = shadesList.find((s) => s.id === val)
                      setNewStock({
                        ...newStock,
                        shadeId: val,
                        category: matched?.category || newStock.category,
                        baseUnit: matched?.baseUnit || newStock.baseUnit,
                        packUnit: matched?.packUnit || newStock.packUnit,
                        unitsPerPack: matched?.unitsPerPack || newStock.unitsPerPack,
                      })
                    }}
                    options={shadesList.map((s) => ({ value: s.id, label: `${s.id}: ${s.name || s.category}` }))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Row Code</label>
                  <input
                    type="text"
                    value={newStock.row}
                    onChange={(e) => setNewStock({ ...newStock, row: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Col Code</label>
                  <input
                    type="text"
                    value={newStock.col}
                    onChange={(e) => setNewStock({ ...newStock, col: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Packaging Conversion Ratio Card */}
              <div className="p-3.5 bg-indigo-50/50 border border-indigo-100 rounded-xl space-y-2">
                <span className="text-[11px] font-bold text-indigo-950">Packaging Conversion Calculation</span>
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Packs Count</label>
                    <input
                      type="number"
                      min="1"
                      value={newStock.packsCount}
                      onChange={(e) => setNewStock({ ...newStock, packsCount: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Units / Pack</label>
                    <input
                      type="number"
                      min="1"
                      value={newStock.unitsPerPack}
                      onChange={(e) => setNewStock({ ...newStock, unitsPerPack: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">Base Unit</label>
                    <input
                      type="text"
                      value={newStock.baseUnit}
                      onChange={(e) => setNewStock({ ...newStock, baseUnit: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-indigo-900 font-bold pt-1 border-t border-indigo-100">
                  <span>Computed Base Stock:</span>
                  <span className="font-mono text-xs">
                    {((Number(newStock.packsCount) || 0) * (Number(newStock.unitsPerPack) || 1)).toLocaleString()} {newStock.baseUnit}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-none justify-center px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-xl font-semibold transition cursor-pointer text-center disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-none justify-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-sm transition cursor-pointer text-center flex items-center gap-2 disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving to DB...</span>
                    </>
                  ) : (
                    <span>Save to Database</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: VIEW DETAILS */}
      {showDetailsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 space-y-4 text-xs animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Eye className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Stock Item Details</h3>
                  <p className="text-[10px] text-slate-400 font-mono">ID: {showDetailsModal._id || showDetailsModal.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailsModal(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                <div>
                  <p className="text-[10px] text-slate-400 font-bold uppercase">Commodity</p>
                  <p className="font-bold text-slate-900 text-sm">{showDetailsModal.productName}</p>
                  <p className="text-[10px] text-slate-400 font-mono mt-0.5">{showDetailsModal.sku} • {showDetailsModal.category}</p>
                </div>
                <span className="font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded text-xs">
                  {showDetailsModal.location}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Batch No</span>
                  <span className="font-mono font-bold text-slate-800">{showDetailsModal.batchNo}</span>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Expiry Date</span>
                  <span className="font-mono text-slate-800">{showDetailsModal.expiryDate}</span>
                </div>
              </div>

              <div className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100 space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-indigo-950 font-bold">Total Available Stock:</span>
                  <span className="font-mono font-black text-indigo-900 text-sm">
                    {showDetailsModal.availableQty.toLocaleString()} {showDetailsModal.baseUnit}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-indigo-800">
                  <span>Physical Packs:</span>
                  <span className="font-bold">{showDetailsModal.packsCount} {showDetailsModal.packUnit}</span>
                </div>
                <div className="flex justify-between text-[10px] text-slate-500 border-t border-indigo-100/80 pt-1">
                  <span>Packaging Ratio:</span>
                  <span>1 {showDetailsModal.packUnit} = {showDetailsModal.unitsPerPack} {showDetailsModal.baseUnit}</span>
                </div>
              </div>

              <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                <span className="text-slate-500 font-medium">Lab QC Clearance:</span>
                <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  {showDetailsModal.labStatus} ({showDetailsModal.labCertNo})
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const item = showDetailsModal
                  setShowDetailsModal(null)
                  setShowQrModal(item)
                }}
                className="px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-bold transition flex items-center gap-1.5"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR Sticker</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDetailsModal(null)}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: PRINT QR TAG */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-4 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <QrCode className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-900 text-sm">Bin Locator Sticker</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div id="printable-current-stock-qr" className="printable-area border-2 border-dashed border-slate-300 rounded-2xl p-4 bg-white space-y-3 text-center">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 border-b border-slate-200 pb-1.5">
                <span>WAREHOUSE INVENTORY SYSTEM</span>
                <span className="font-mono text-indigo-700 bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-200">
                  {showQrModal.location}
                </span>
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">{showQrModal.productName}</h4>
                <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                  BATCH: {showQrModal.batchNo} • EXP: {showQrModal.expiryDate} • {showQrModal.eslText}
                </p>
              </div>
              <div className="w-28 h-28 bg-white p-2 mx-auto rounded-xl border border-slate-200 flex items-center justify-center shadow-xs">
                {qrCodeDataUrl ? (
                  <img src={qrCodeDataUrl} alt="Bin QR Code" className="w-full h-full object-contain" />
                ) : (
                  <QrCode className="w-full h-full text-slate-800 animate-pulse" />
                )}
              </div>
              <div className="text-[11px] text-slate-700 font-semibold pt-1 border-t border-slate-200">
                Stock: {showQrModal.availableQty.toLocaleString()} {showQrModal.baseUnit} ({showQrModal.packsCount} {showQrModal.packUnit})
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowQrModal(null)}
                className="flex-1 sm:flex-none justify-center px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer text-center"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  printSpecificElement('#printable-current-stock-qr', `Bin Sticker - ${showQrModal.location}`)
                  setShowQrModal(null)
                }}
                className="flex-1 sm:flex-none justify-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer text-center"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Print Sticker</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
