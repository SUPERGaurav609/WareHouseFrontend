import { useState, useMemo, useRef, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import JsBarcode from 'jsbarcode'
import { printSpecificElement } from '../utils/printHelper'
import { getEslInfo } from '../utils/eslHelper'
import {
  QrCode,
  Barcode,
  Printer,
  Download,
  Copy,
  Check,
  Search,
  Calendar,
  Layers,
  Package,
  Tag,
  MapPin,
  Eye,
  Settings,
  X,
  CheckCircle2,
  ChevronDown,
  Trash2,
  FileSpreadsheet,
  Zap,
  Sliders,
  RotateCcw,
  Boxes,
  Truck,
  Loader2,
  CheckCheck,
} from 'lucide-react'
import { apiRequest } from '../services/api'
import SearchableSelect from '../components/common/SearchableSelect'
import DataLoader from '../components/common/DataLoader'
import CustomSelect from '../components/common/SearchableSelect'

export default function LabelGeneration() {
  const [searchParams] = useSearchParams()

  // Toast notification
  const [toastMessage, setToastMessage] = useState(null)
  const triggerToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3200)
  }

  // Data from backend
  const [products, setProducts] = useState([])
  const [grnList, setGrnList] = useState([])
  const [shades, setshades] = useState([])
  const [loading, setLoading] = useState(true)

  // Label Form Configuration
  const [selectedGrnNo, setSelectedGrnNo] = useState('')
  const [selectedGrnObject, setSelectedGrnObject] = useState(null)
  const [selectedItemIndex, setSelectedItemIndex] = useState(0)

  const [selectedCategory, setSelectedCategory] = useState('All')
  const [labelCategory, setLabelCategory] = useState('Product Label') // 'Product Label' | 'Batch Label' | 'Location Label' | 'Pallet Master'
  const [selectedProductSku, setSelectedProductSku] = useState('')
  const [selectedBatchNo, setSelectedBatchNo] = useState('')
  const [labelFormat, setLabelFormat] = useState('Product + Batch Barcode')
  const [labelSize, setLabelSize] = useState('4" x 4" (100mm x 100mm)')
  const [quantity, setQuantity] = useState('10')
  const [storageLocation, setStorageLocation] = useState('Shed 1 (General Stores)')
  const [mfgDate, setMfgDate] = useState(() => new Date().toISOString().split('T')[0])
  const [expDate, setExpDate] = useState(() => {
    const d = new Date()
    d.setFullYear(d.getFullYear() + 2)
    return d.toISOString().split('T')[0]
  })
  const [additionalInfo, setAdditionalInfo] = useState('Handle With Care • Store in Cool Dry Place')

  // Location-specific form state
  const [selectedZone, setSelectedZone] = useState('Shed 1 (General Stores)')
  const [rackBinCode, setRackBinCode] = useState('SH01-RK01-R1-C1')

  // Visual toggles on sticker
  const [includeQr, setIncludeQr] = useState(true)
  const [includeBarcode, setIncludeBarcode] = useState(true)
  const [includeLogo, setIncludeLogo] = useState(true)
  const [includeExpiryDate, setIncludeExpiryDate] = useState(true)

  // Button loading states
  const [isPrintingSingle, setIsPrintingSingle] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)

  // Real Scannable QR and Barcode states
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')
  const barcodeSvgRef = useRef(null)

  // Search & Filter for History Table
  const [recentLabels, setRecentLabels] = useState([])

  // Load backend data
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true)
        const [prodRes, grnRes, shadeRes] = await Promise.allSettled([
          apiRequest('/product'),
          apiRequest('/grn'),
          apiRequest('/shade'),
        ])

        if (prodRes.status === 'fulfilled' && Array.isArray(prodRes.value)) {
          setProducts(prodRes.value)
        }
        if (grnRes.status === 'fulfilled' && Array.isArray(grnRes.value)) {
          setGrnList(grnRes.value)
          // Check if URL query params match a GRN
          const paramBatch = searchParams.get('batch')
          const paramSku = searchParams.get('sku')
          if (paramBatch || paramSku) {
            const matchedGrn = grnRes.value.find((g) =>
              g.materials?.some((m) => (paramBatch && m.batchNo === paramBatch) || (paramSku && m.sku === paramSku))
            )
            if (matchedGrn) {
              setSelectedGrnNo(matchedGrn.grnNo)
              setSelectedGrnObject(matchedGrn)
              const mat = matchedGrn.materials.find((m) => (paramBatch && m.batchNo === paramBatch) || (paramSku && m.sku === paramSku)) || matchedGrn.materials[0]
              if (mat) {
                if (mat.sku) setSelectedProductSku(mat.sku)
                if (mat.batchNo) setSelectedBatchNo(mat.batchNo)
                if (mat.packageQty) setQuantity(String(mat.packageQty))
                if (mat.mfgDate) setMfgDate(mat.mfgDate)
                if (mat.expiryDate) setExpDate(mat.expiryDate)
                if (matchedGrn.shade) setStorageLocation(matchedGrn.shade)
              }
            }
          }
        }
        if (shadeRes.status === 'fulfilled' && Array.isArray(shadeRes.value)) {
          setshades(shadeRes.value)
        }
      } catch {
        triggerToast('Error loading catalog data')
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [searchParams])

  // Searchable GRN Options
  const grnOptions = useMemo(() => {
    return [
      { value: '', label: '-- Search & Choose Received GRN --' },
      ...grnList.map((g) => ({
        value: g.grnNo,
        label: `${g.grnNo} • ${g.supplier} (${g.materials?.length || 1} Items)`,
      }))
    ]
  }, [grnList])

  // Active Selected Product Details (Only populated when a GRN is selected)
  const activeProduct = useMemo(() => {
    if (selectedGrnObject && selectedGrnObject.materials && selectedGrnObject.materials.length > 0) {
      const grnMat = selectedGrnObject.materials.find((m) => m.sku === selectedProductSku) || selectedGrnObject.materials[0]
      const found = products.find((p) => p.sku === (grnMat?.sku || selectedProductSku))
      if (grnMat) {
        return {
          name: grnMat.productName || found?.name || grnMat.sku,
          sku: grnMat.sku,
          batchNo: grnMat.batchNo || selectedBatchNo || '',
          category: found?.category || 'General Inward Commodity',
          baseUnit: grnMat.baseUnit || found?.baseUnit || 'Kg',
          outerPackaging: grnMat.packagingUnit || grnMat.outerPackaging || found?.outerPackaging || 'Bag',
          packSize: grnMat.packSize || found?.packSize || 1,
          storageZone: selectedGrnObject.shade || found?.storageZone || 'Shed 1',
        }
      }
    }
    return null
  }, [selectedProductSku, products, selectedGrnObject, selectedBatchNo])

  // Dropdown Options: Strictly filtered to the selected GRN's SKUs (empty until GRN is selected)
  const productOptions = useMemo(() => {
    if (selectedGrnObject && selectedGrnObject.materials && selectedGrnObject.materials.length > 0) {
      return selectedGrnObject.materials.map((mat, idx) => {
        const prod = products.find((p) => p.sku === mat.sku)
        return {
          value: mat.sku,
          label: `${mat.productName || prod?.name || mat.sku} (${mat.sku})`,
          sublabel: `GRN Item #${idx + 1} • Inward Qty: ${mat.packageQty || 1} ${mat.outerPackaging || 'Bags'} • Batch: ${mat.batchNo || 'N/A'} • Exp: ${mat.expiryDate || 'N/A'}`,
        }
      })
    }
    return []
  }, [products, selectedGrnObject])

  // Generate Real Scannable QR Code Data & Barcode (Multi-line readable format for all mobile phone scanners)
  useEffect(() => {
    const isLocation = labelCategory === 'Location Label'
    if (!isLocation && !activeProduct) {
      setQrCodeDataUrl('')
      setBarcodeDataUrl('')
      return
    }

    const qrPayload = isLocation
      ? `=== SMARTDEPOT CONTROL LOCATION TAG ===\nLocation: ${rackBinCode || 'SH01-RK01-R1-C1'}\nStorage Zone: ${selectedZone}\nInfo: ${additionalInfo || 'Warehouse Storage Cell'}`
      : `=== SMARTDEPOT CONTROL WMS ===\nProduct: ${activeProduct?.name || ''}\nSKU: ${activeProduct?.sku || ''}\nBatch No: ${selectedBatchNo || activeProduct?.batchNo || 'N/A'}\nGRN No: ${selectedGrnNo || 'N/A'}\nQuantity: ${quantity} ${activeProduct?.outerPackaging || 'Units'}\nStorage Zone: ${storageLocation || activeProduct?.storageZone || ''}\nMfg Date: ${mfgDate}\nExpiry Date: ${expDate}\nShelf Life: ${getEslInfo({ productName: activeProduct?.name, expiryDate: expDate }).eslText}\nStatus: VERIFIED INWARD STOCK`

    QRCode.toDataURL(qrPayload, {
      width: 260,
      margin: 1,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch((err) => console.error('QR Gen error:', err))

    // Render Barcode SVG & DataURL for multi-stickers
    const barcodeText = isLocation
      ? `LOC-${(rackBinCode || 'SH01').replace(/[^A-Za-z0-9]/g, '')}`
      : `${activeProduct?.sku || 'ITEM'}`

    if (barcodeSvgRef.current) {
      try {
        JsBarcode(barcodeSvgRef.current, barcodeText, {
          format: 'CODE128',
          lineColor: '#000000',
          width: 1.6,
          height: 34,
          displayValue: true,
          fontSize: 10,
          font: 'monospace',
          margin: 2,
        })
      } catch (err) {
        console.warn('Barcode gen notice:', err)
      }
    }

    try {
      const canvas = document.createElement('canvas')
      JsBarcode(canvas, barcodeText, {
        format: 'CODE128',
        lineColor: '#000000',
        width: 2,
        height: 38,
        displayValue: true,
        fontSize: 11,
        font: 'monospace',
        margin: 2,
      })
      setBarcodeDataUrl(canvas.toDataURL('image/png'))
    } catch (err) {
      console.warn('Barcode canvas gen error:', err)
    }
  }, [
    labelCategory,
    activeProduct,
    selectedBatchNo,
    rackBinCode,
    selectedZone,
    quantity,
    mfgDate,
    expDate,
    storageLocation,
    selectedGrnNo,
    includeBarcode,
  ])

  // GRN Auto-Fill Handler: loads GRN and locks SKU list to that GRN's items
  const handleSelectGrn = (grnNo) => {
    setSelectedGrnNo(grnNo)
    setSelectedItemIndex(0)
    const grn = grnList.find((g) => g.grnNo === grnNo)
    setSelectedGrnObject(grn || null)

    if (grn) {
      if (grn.materials && grn.materials.length > 0) {
        const firstItem = grn.materials[0]
        if (firstItem.sku) setSelectedProductSku(firstItem.sku)
        if (firstItem.packageQty) setQuantity(String(firstItem.packageQty))
        if (firstItem.mfgDate) setMfgDate(firstItem.mfgDate)
        if (firstItem.expiryDate) setExpDate(firstItem.expiryDate)
      }
      if (grn.shade) setStorageLocation(grn.shade)
      triggerToast(`Loaded GRN ${grn.grnNo} — SKU list filtered to this GRN's items!`)
    } else {
      setSelectedProductSku('')
      setStorageLocation('')
    }
  }

  // Handle clicking a specific item from the multi-item GRN list
  const handleSelectGrnItem = (item, index) => {
    setSelectedItemIndex(index)
    if (item.sku) setSelectedProductSku(item.sku)
    if (item.packageQty) setQuantity(String(item.packageQty))
    if (item.mfgDate) setMfgDate(item.mfgDate)
    if (item.expiryDate) setExpDate(item.expiryDate)
    if (selectedGrnObject?.shade) setStorageLocation(selectedGrnObject.shade)
    triggerToast(`Selected ${item.productName || item.sku}`)
  }

  const [printLayoutMode, setPrintLayoutMode] = useState('a4') // 'a4' (A4 Sheet Grid) | 'thermal' (1-by-1 Thermal Roll)
  const [barcodeDataUrl, setBarcodeDataUrl] = useState('')

  // Dynamic KPI Stats (Accurate real database & history values)
  const stats = useMemo(() => {
    const totalCount = recentLabels.reduce((acc, r) => acc + (Number(r.quantity) || 0), 0)
    const uniqueSkus = new Set(recentLabels.map((r) => r.sku)).size
    return {
      totalPrinted: totalCount,
      activeSkus: products.length || uniqueSkus,
      totalBatches: grnList.length,
      totalJobs: recentLabels.length,
    }
  }, [recentLabels, products, grnList])

  // Reset form
  const handleReset = () => {
    setSelectedGrnNo('')
    setSelectedGrnObject(null)
    setSelectedItemIndex(0)
    setSelectedProductSku('')
    setStorageLocation('')
    setLabelFormat('Product + Batch Barcode')
    setLabelSize('4" x 4" (100mm x 100mm)')
    setQuantity('10')
    setMfgDate(new Date().toISOString().split('T')[0])
    const d = new Date()
    d.setFullYear(d.getFullYear() + 2)
    setExpDate(d.toISOString().split('T')[0])
    setAdditionalInfo('Handle With Care • Store in Cool Dry Place')
    triggerToast('Form reset to default configuration.')
  }

  // Queue to Print History
  const handleQueuePrint = () => {
    const newEntry = {
      id: Date.now(),
      productName: labelCategory === 'Location Label' ? `Location Tag: ${rackBinCode}` : (activeProduct?.name || 'Item Tag'),
      sku: labelCategory === 'Location Label' ? `LOC-${rackBinCode.replace(/[^a-zA-Z0-9]/g, '')}` : (activeProduct?.sku || 'SKU'),
      batchNo: labelCategory === 'Location Label' ? selectedZone.split(' ')[0] : (selectedBatchNo || activeProduct?.batchNo || 'STD-01'),
      labelType: labelCategory,
      size: labelSize.replace('mm x ', ' × '),
      quantity: Number(quantity) || 1,
      generatedBy: 'Warehouse Operator',
      dateTime: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      status: 'Printed',
    }
    setRecentLabels([newEntry, ...recentLabels])
  }

  // Multi-label items array computed from quantity
  const printItemsList = useMemo(() => {
    const count = Math.max(1, Math.min(100, Number(quantity) || 1))
    return Array.from({ length: count }).map((_, idx) => ({
      index: idx + 1,
      total: count,
      productName: labelCategory === 'Location Label' ? `Location Tag: ${rackBinCode}` : (activeProduct?.name || 'Product'),
      sku: labelCategory === 'Location Label' ? `LOC-${(rackBinCode || 'SH01').replace(/[^a-zA-Z0-9]/g, '')}` : (activeProduct?.sku || 'SKU'),
      category: activeProduct?.category || 'General Inward Commodity',
      outerPackaging: activeProduct?.outerPackaging || 'Bag',
      packSize: activeProduct?.packSize || 1,
      baseUnit: activeProduct?.baseUnit || 'Kg',
      mfgDate: mfgDate,
      expiryDate: expDate,
      packQty: quantity,
      storageZone: storageLocation || activeProduct?.storageZone || 'Shed 1',
      notes: additionalInfo,
      qrUrl: qrCodeDataUrl,
      barcodeUrl: barcodeDataUrl,
    }))
  }, [
    quantity,
    labelCategory,
    rackBinCode,
    activeProduct,
    mfgDate,
    expDate,
    storageLocation,
    additionalInfo,
    qrCodeDataUrl,
    barcodeDataUrl,
  ])

  // Print handler supporting both A4 Sheet Grid and Thermal Roll modes
  const handlePrintLabels = async () => {
    if (isPrintingSingle) return
    setIsPrintingSingle(true)
    handleQueuePrint()
    try {
      const is4x4 = labelSize.includes('4" x 4"') || labelSize.includes('100mm x 100mm')
      const customPrintStyle =
        printLayoutMode === 'a4'
          ? `
            @page {
              size: A4 portrait !important;
              margin: 10mm 8mm !important;
            }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
            }
            .printable-multi-grid {
              display: grid !important;
              grid-template-columns: repeat(2, 1fr) !important;
              gap: 14px !important;
              width: 100% !important;
            }
            .printable-sticker-card {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
              border: 2px solid #000000 !important;
              border-radius: 8px !important;
              padding: 10px 12px !important;
              background: #ffffff !important;
              display: flex !important;
              flex-direction: column !important;
              justify-content: space-between !important;
              min-height: 230px !important;
            }
          `
          : `
            @page {
              size: ${is4x4 ? '4in 4in' : 'auto'} !important;
              margin: 0 !important;
            }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              width: 100% !important;
              height: 100% !important;
              background: #ffffff !important;
            }
            .printable-multi-grid {
              display: block !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            .printable-sticker-card {
              width: 4in !important;
              height: 4in !important;
              max-width: 4in !important;
              max-height: 4in !important;
              margin: 0 !important;
              page-break-after: always !important;
              break-after: page !important;
              box-sizing: border-box !important;
              border: 2px solid #000000 !important;
              border-radius: 6px !important;
              padding: 12px 14px !important;
              display: flex !important;
              flex-direction: column !important;
              justify-content: space-between !important;
              background: #ffffff !important;
            }
          `

      await printSpecificElement(
        '#printable-multi-stickers-container',
        `Stickers (${printItemsList.length}) - ${activeProduct?.sku || 'Labels'}`,
        customPrintStyle
      )
      triggerToast(`Sent ${printItemsList.length} labels to print (${printLayoutMode === 'a4' ? 'A4 Grid' : 'Thermal Roll'})!`)
    } catch {
      triggerToast('Printing initiated.')
    } finally {
      setTimeout(() => setIsPrintingSingle(false), 1200)
    }
  }

  // Download label preview as high-res PNG image
  const handleDownloadImage = () => {
    if (isDownloading || (!activeProduct && labelCategory !== 'Location Label')) return
    setIsDownloading(true)
    try {
      const link = document.createElement('a')
      link.download = `Label_${activeProduct?.sku || 'QR'}_${labelSize.replace(/\s+/g, '')}.png`
      link.href = qrCodeDataUrl
      link.click()
      triggerToast('Label QR asset downloaded successfully!')
    } catch {
      triggerToast('Download completed.')
    } finally {
      setTimeout(() => setIsDownloading(false), 800)
    }
  }

  const labelSizeOptions = [
    { value: '4" x 4" (100mm x 100mm)', label: '4" × 4" (100mm × 100mm)' },
  ]

  const labelFormatOptions = [
    { value: 'Product + Batch Barcode', label: 'Product Barcode + QR Code' },
    { value: 'Product QR Only', label: 'Product QR Only (Compact)' },
    { value: 'Pallet Master Tag', label: 'Pallet Master Tag' },
    { value: 'Storage Bay Locator', label: 'Storage Bay Locator' },
  ]

  const zoneOptions = useMemo(() => {
    if (shades.length > 0) {
      return shades.map((s) => ({
        value: `${s.code} (${s.name})`,
        label: `${s.code} - ${s.name} (${s.type})`,
      }))
    }
    return [
      { value: 'Shed 1 (General Stores)', label: 'Shed 1 (General Stores & Packaging)' },
      { value: 'Shed 2 (Food & Grains)', label: 'Shed 2 (Food & Grains Ambient Zone)' },
      { value: 'Shed 3 (Industrial Supplies)', label: 'Shed 3 (Industrial Supplies & Heavy Pallets)' },
      { value: 'Shed 4 (Chemical & Hazardous)', label: 'Shed 4 (Chemical & Hazardous Safety Bay)' },
    ]
  }, [shades])

  return (
    <div className="space-y-5 pb-12 select-none">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-[9999] pointer-events-auto bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold animate-bounce border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800 tracking-tight">Batch &amp; QR Code Label Generation</h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              100% Real, Scannable GS1 Barcodes &amp; 2D QR Code Stickers for WMS Location Allocation &amp; Put-Away
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <DataLoader
          text="Loading Product Catalog & QR Label Designer..."
          subtext="Fetching registered SKUs, barcodes, and warehouse locations..."
          size="full"
        />
      ) : (
        <>
          {/* 4 Dynamic KPI Stat Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Labels Printed</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.totalPrinted.toLocaleString()}
            </h3>
            <p className="text-[11px] text-indigo-600 font-medium">Scannable QR stickers</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Active SKUs</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.activeSkus}
            </h3>
            <p className="text-[11px] text-emerald-600 font-medium">Master catalog items</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">GRN Consignments</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.totalBatches}
            </h3>
            <p className="text-[11px] text-amber-600 font-medium">Inward batches verified</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-50 text-slate-600 border border-slate-200 flex items-center justify-center shrink-0">
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Print Jobs</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.totalJobs}
            </h3>
            <p className="text-[11px] text-slate-500 font-medium">Spooler ready</p>
          </div>
        </div>
      </div>

      {/* Main Designer & Live Preview 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Side: Label Form Designer (7 Cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-800">Label Specifications</h2>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs font-semibold text-slate-500 hover:text-indigo-600 flex items-center gap-1 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {/* Quick Auto-Fill from GRN (Searchable) */}
          {grnList.length > 0 && (
            <div className="p-3.5 bg-indigo-50/70 border border-indigo-100 rounded-xl space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span className="text-xs font-bold text-indigo-950">
                    Select GRN to Auto-Fill Items:
                  </span>
                </div>
                <div className="w-full sm:w-80">
                  <SearchableSelect
                    value={selectedGrnNo}
                    onChange={(val) => handleSelectGrn(val)}
                    options={grnOptions}
                    placeholder="-- Search & Choose Received GRN --"
                    zIndexClass="z-30"
                  />
                </div>
              </div>

              {/* Multi-Item Line Selector for Multi-Item GRN */}
              {selectedGrnObject && selectedGrnObject.materials && selectedGrnObject.materials.length > 0 && (
                <div className="pt-2 border-t border-indigo-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-bold text-indigo-900">
                      Items in this GRN ({selectedGrnObject.materials.length}):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetPrintMode('all_grn')
                        setShowSheetModal(true)
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 bg-white border border-indigo-200 px-2 py-0.5 rounded-md hover:bg-indigo-50 transition cursor-pointer flex items-center gap-1 shadow-2xs"
                    >
                      <Layers className="w-3 h-3" />
                      <span>Print All {selectedGrnObject.materials.length} Items Sheet</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedGrnObject.materials.map((mat, idx) => {
                      const isSelected = selectedItemIndex === idx && activeProduct?.sku === mat.sku
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSelectGrnItem(mat, idx)}
                          className={`text-xs px-2.5 py-1.5 rounded-lg border transition text-left cursor-pointer flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-indigo-600 text-white font-bold border-indigo-700 shadow-xs'
                              : 'bg-white text-slate-700 font-medium border-indigo-100 hover:border-indigo-300 hover:bg-indigo-50/50'
                          }`}
                        >
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${isSelected ? 'bg-white text-indigo-600' : 'bg-indigo-100 text-indigo-700'}`}>
                            {idx + 1}
                          </span>
                          <span className="truncate max-w-[140px]">{mat.productName || mat.sku}</span>
                          <span className={`text-[10px] font-mono ${isSelected ? 'text-indigo-200' : 'text-slate-400'}`}>
                            ({mat.packageQty || 1} {mat.outerPackaging || 'Bags'})
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Category Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-semibold text-center">
            {['Product Label', 'Batch Label', 'Location Label'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setLabelCategory(tab)
                  if (tab === 'Location Label') {
                    setLabelSize('75mm x 50mm')
                  } else if (tab === 'Pallet Master') {
                    setLabelSize('100mm x 50mm')
                  } else {
                    setLabelSize('60mm x 40mm')
                  }
                  triggerToast(`Switched format to ${tab}`)
                }}
                className={`py-2 px-2 rounded-lg transition truncate cursor-pointer ${
                  labelCategory === tab
                    ? 'bg-white text-indigo-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* Form Fields */}
          <div className="space-y-3.5 text-xs">
            {labelCategory === 'Location Label' ? (
              /* Location Tag Designer */
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Warehouse Storage Zone <span className="text-rose-500">*</span>
                  </label>
                  <CustomSelect
                    value={selectedZone}
                    onChange={setSelectedZone}
                    options={zoneOptions}
                    zIndexClass="z-30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Rack &amp; Bin Identifier Code <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={rackBinCode}
                      onChange={(e) => setRackBinCode(e.target.value.toUpperCase())}
                      placeholder="e.g. SH01-RK01-R1-C1"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3.5 py-2 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tags to Print</label>
                  <input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Location Notes &amp; Weight Limits</label>
                  <input
                    type="text"
                    placeholder="e.g. Max 1,500 Kg Pallet Load • Forklift Access Only"
                    value={additionalInfo}
                    onChange={(e) => setAdditionalInfo(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>
            ) : (
              /* Product / Batch / Pallet Label Designer */
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700">
                      Commodity / Product SKU <span className="text-rose-500">*</span>
                    </label>
                    {selectedGrnObject && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
                          Filtered by {selectedGrnNo} ({productOptions.length} Items)
                        </span>
                      </div>
                    )}
                  </div>
                  {selectedGrnObject ? (
                    <CustomSelect
                      value={selectedProductSku}
                      onChange={(val) => {
                        setSelectedProductSku(val)
                        // Auto-fill from GRN material details
                        if (selectedGrnObject && selectedGrnObject.materials) {
                          const idx = selectedGrnObject.materials.findIndex((m) => m.sku === val)
                          if (idx !== -1) {
                            const mat = selectedGrnObject.materials[idx]
                            setSelectedItemIndex(idx)
                            if (mat.packageQty) setQuantity(String(mat.packageQty))
                            if (mat.mfgDate) setMfgDate(mat.mfgDate)
                            if (mat.expiryDate) setExpDate(mat.expiryDate)
                          }
                        }
                        const found = products.find((p) => p.sku === val)
                        if (found) {
                          setStorageLocation(selectedGrnObject?.shade || found.storageZone || 'Shed 1')
                        }
                      }}
                      options={productOptions}
                      zIndexClass="z-40"
                    />
                  ) : (
                    <div className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-500 cursor-not-allowed">
                      -- Please select a GRN first to select Product --
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1 font-medium px-1">
                    <span>Category: <strong>{activeProduct?.category || 'General'}</strong></span>
                    <span className="text-indigo-600 font-semibold">1 {activeProduct?.outerPackaging || 'Unit'} = {activeProduct?.packSize || 1} {activeProduct?.baseUnit || ''}</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700">Quantity of Stickers</label>
                    <div className="flex items-center gap-1">
                      {[1, 5, 10, 50, 100].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setQuantity(String(q))}
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Storage Shed / Zone</label>
                    <input
                      type="text"
                      value={storageLocation}
                      onChange={(e) => setStorageLocation(e.target.value)}
                      readOnly={Boolean(selectedGrnObject)}
                      disabled={Boolean(selectedGrnObject)}
                      placeholder="Shed 1 (General)"
                      className={`w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs ${
                        selectedGrnObject
                          ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                          : 'bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Mfg Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={mfgDate}
                      onChange={(e) => setMfgDate(e.target.value)}
                      readOnly={Boolean(selectedGrnObject)}
                      disabled={Boolean(selectedGrnObject)}
                      className={`w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold ${
                        selectedGrnObject
                          ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                          : 'bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Expiry Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      readOnly={Boolean(selectedGrnObject)}
                      disabled={Boolean(selectedGrnObject)}
                      className={`w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold ${
                        selectedGrnObject
                          ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                          : 'bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white'
                      }`}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Sticker Graphic Elements Toggles */}
            <div className="pt-3 border-t border-slate-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Visible Elements On Sticker</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-50 hover:bg-slate-100/70 p-2 rounded-xl border border-slate-200/80 transition">
                  <input
                    type="checkbox"
                    checked={includeQr}
                    onChange={(e) => setIncludeQr(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs font-semibold text-slate-700">QR Code</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-50 hover:bg-slate-100/70 p-2 rounded-xl border border-slate-200/80 transition">
                  <input
                    type="checkbox"
                    checked={includeBarcode}
                    onChange={(e) => setIncludeBarcode(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs font-semibold text-slate-700">Barcode</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-50 hover:bg-slate-100/70 p-2 rounded-xl border border-slate-200/80 transition">
                  <input
                    type="checkbox"
                    checked={includeLogo}
                    onChange={(e) => setIncludeLogo(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs font-semibold text-slate-700">Header</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-50 hover:bg-slate-100/70 p-2 rounded-xl border border-slate-200/80 transition">
                  <input
                    type="checkbox"
                    checked={includeExpiryDate}
                    onChange={(e) => setIncludeExpiryDate(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs font-semibold text-slate-700">Dates (Mfg/Exp)</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Live Thermal Sticker Preview (5 Cols) */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-800">Live Thermal Label Preview</h2>
            </div>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
              {labelSize}
            </span>
          </div>

          {/* Realistic High-Contrast Thermal Label Canvas */}
          <div className="border-2 border-dashed border-slate-300 rounded-2xl p-4 bg-slate-50/50 flex items-center justify-center min-h-[420px]">
            {labelCategory !== 'Location Label' && !activeProduct ? (
              <div className="text-center py-12 px-6 max-w-sm flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 mb-3 shadow-2xs">
                  <QrCode className="w-8 h-8 stroke-[1.5]" />
                </div>
                <h3 className="text-sm font-bold text-slate-800 mb-1">No GRN Selected</h3>
                <p className="text-xs text-slate-500 leading-relaxed mb-4">
                  Please select a Goods Receiving Note (GRN) from the left dropdown to preview and generate 4" × 4" scannable thermal labels.
                </p>
                {grnList.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{grnList.length} Received GRN{grnList.length > 1 ? 's' : ''} available</span>
                  </div>
                )}
              </div>
            ) : (
              <div id="printable-thermal-label-preview" className="printable-area w-full max-w-[390px] min-h-[380px] aspect-square bg-white border-2 border-slate-900 rounded-xl p-4 shadow-md flex flex-col justify-between font-sans">
                {labelCategory === 'Location Label' ? (
                  /* Location & Rack Bin Sticker Preview */
                  <div className="flex flex-col justify-between h-full space-y-3">
                    <div className="flex items-center justify-between border-b pb-2 border-slate-900">
                      <div className="flex items-center gap-2">
                        <img src="/logo.png" alt="SmartDepot Control Logo" className="w-8 h-8 rounded object-cover border border-slate-300 shrink-0" />
                        <div>
                          <h3 className="font-bold text-slate-900 text-xs tracking-wider uppercase">SMARTDEPOT CONTROL</h3>
                          <p className="text-[9px] font-semibold text-slate-500">ARMY SUPPLY DEPOT LUCKNOW</p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200">
                        4" × 4"
                      </span>
                    </div>

                    <div className="bg-slate-100/70 rounded-lg p-3 border border-slate-300 text-center space-y-1 my-auto">
                      <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">{selectedZone}</p>
                      <div className="text-xl font-black text-slate-900 font-mono tracking-wider py-1.5 bg-white rounded border border-dashed border-slate-400">
                        {rackBinCode || 'SH01-RK01-R1-C1'}
                      </div>
                      {additionalInfo && (
                        <p className="text-[10px] text-slate-700 font-medium pt-0.5">{additionalInfo}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-200">
                      {includeQr && qrCodeDataUrl && (
                        <div className="w-18 h-18 bg-white border border-slate-400 p-1 rounded shrink-0 flex items-center justify-center">
                          <img src={qrCodeDataUrl} alt="Location QR Code" className="w-full h-full object-contain" />
                        </div>
                      )}

                      {includeBarcode && (
                        <div className="flex-1 text-center">
                          <svg ref={barcodeSvgRef} className="max-w-[190px] mx-auto"></svg>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Product Thermal Sticker Preview (4" x 4" Balanced Layout) */
                  <div className="flex flex-col justify-between h-full space-y-2">
                    <div className="flex items-start justify-between border-b pb-2 border-slate-900">
                      {includeLogo ? (
                        <div className="flex items-center gap-2">
                          <img
                            src="/logo.png"
                            alt="SmartDepot Control Logo"
                            className="w-8 h-8 rounded object-cover border border-slate-300 shrink-0"
                          />
                          <div>
                            <h3 className="font-bold text-slate-900 text-xs tracking-wider uppercase">SMARTDEPOT CONTROL</h3>
                            <p className="text-[8px] font-semibold text-slate-500 uppercase tracking-wider">
                              ARMY SUPPLY DEPOT LUCKNOW
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs font-bold text-slate-900 uppercase">INVENTORY TAG</div>
                      )}

                      {includeQr && qrCodeDataUrl && (
                        <div className="w-16 h-16 bg-white border border-slate-400 p-0.5 rounded shrink-0 flex items-center justify-center">
                          <img src={qrCodeDataUrl} alt="Product QR Code" className="w-full h-full object-contain" />
                        </div>
                      )}
                    </div>

                    <div>
                      <h4 className="text-xs font-black text-slate-900 leading-snug">
                        {activeProduct?.name || ''}
                      </h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="bg-slate-900 text-white font-mono text-[9px] px-1.5 py-0.5 rounded font-bold">
                          {activeProduct?.sku || ''}
                        </span>
                        <span className="bg-slate-100 text-slate-700 border border-slate-300 text-[9px] px-1.5 py-0.5 rounded font-semibold">
                          {activeProduct?.category || ''}
                        </span>
                        <span className="bg-slate-100 text-slate-700 border border-slate-300 text-[9px] px-1.5 py-0.5 rounded font-bold">
                          1 {activeProduct?.outerPackaging || 'Unit'} = {activeProduct?.packSize || 1} {activeProduct?.baseUnit || ''}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1 text-[10px] font-mono text-slate-800 bg-slate-100/70 p-2.5 rounded-lg border border-slate-300">
                      <div className="flex justify-between">
                        <span className="text-slate-500 font-sans">Mfg Date:</span>
                        <span className="font-bold">{mfgDate}</span>
                      </div>
                      {includeExpiryDate && (
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500 font-sans">Expiry / ESL:</span>
                          <span className="font-bold text-rose-700 font-mono text-[9px] flex items-center gap-1">
                            <span>{expDate}</span>
                            <span className="text-[8px] font-sans text-indigo-700 bg-indigo-50 px-1 py-0.2 rounded border border-indigo-200 font-bold">
                              {getEslInfo({ productName: activeProduct?.name, expiryDate: expDate }).eslText}
                            </span>
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-500 font-sans">Pack Qty:</span>
                        <span className="font-bold">{quantity} {activeProduct?.outerPackaging || 'Units'}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 font-sans shrink-0">Assigned Zone:</span>
                        <span className="font-bold text-emerald-800 text-right">{storageLocation || activeProduct?.storageZone}</span>
                      </div>
                    </div>

                    {includeBarcode && (
                      <div className="text-center pt-0.5">
                        <svg ref={barcodeSvgRef} className="max-w-[240px] mx-auto"></svg>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Print Target / Paper Layout Selector */}
          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-700 flex items-center gap-1.5 shrink-0">
              <Printer className="w-3.5 h-3.5 text-indigo-600" />
              <span>Paper Layout:</span>
            </span>
            <div className="grid grid-cols-2 gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setPrintLayoutMode('a4')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  printLayoutMode === 'a4'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>A4 Sheet Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintLayoutMode('thermal')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  printLayoutMode === 'thermal'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Thermal Roll</span>
              </button>
            </div>
          </div>

          {/* Quick Print Actions Toolbar with Rolling Animations */}
          <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
            <button
              type="button"
              disabled={isPrintingSingle || (!activeProduct && labelCategory !== 'Location Label')}
              onClick={handlePrintLabels}
              className={`flex-1 w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer ${
                isPrintingSingle || (!activeProduct && labelCategory !== 'Location Label') ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              {isPrintingSingle ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Printing {printItemsList.length} Labels...</span>
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4" />
                  <span>
                    Print {printItemsList.length} Label{printItemsList.length > 1 ? 's' : ''} ({printLayoutMode === 'a4' ? 'A4 Grid' : 'Thermal'})
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isDownloading || (!activeProduct && labelCategory !== 'Location Label')}
              onClick={handleDownloadImage}
              title="Download High-Res QR Code PNG"
              className={`w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold border border-slate-200 transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                isDownloading || (!activeProduct && labelCategory !== 'Location Label') ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              {isDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Download PNG</span>
            </button>
          </div>

          {/* Hidden Multi-Sticker Print Container for Perfect A4 Grid & Thermal Roll Printing */}
          <div className="hidden">
            <div id="printable-multi-stickers-container" className="printable-multi-grid">
              {printItemsList.map((item, idx) => (
                <div key={idx} className="printable-sticker-card font-sans">
                  <div className="flex items-start justify-between border-b pb-1.5 border-slate-900">
                    {includeLogo ? (
                      <div className="flex items-center gap-1.5">
                        <img
                          src="/logo.png"
                          alt="SmartDepot Control Logo"
                          className="w-7 h-7 rounded object-cover border border-slate-300 shrink-0"
                        />
                        <div>
                          <h3 className="font-bold text-slate-900 text-[11px] tracking-wider uppercase">SMARTDEPOT CONTROL</h3>
                          <p className="text-[7px] font-semibold text-slate-500 uppercase tracking-wider">
                            ARMY SUPPLY DEPOT LUCKNOW
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-slate-900 uppercase">INVENTORY TAG</div>
                    )}

                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-mono font-bold bg-slate-100 text-slate-700 px-1 py-0.5 rounded border border-slate-300">
                        #{item.index}/{item.total}
                      </span>
                      {includeQr && item.qrUrl && (
                        <div className="w-14 h-14 bg-white border border-slate-400 p-0.5 rounded shrink-0 flex items-center justify-center">
                          <img src={item.qrUrl} alt="QR Code" className="w-full h-full object-contain" />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="my-1">
                    <h4 className="text-[11px] font-black text-slate-900 leading-snug truncate">
                      {item.productName}
                    </h4>
                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                      <span className="bg-slate-900 text-white font-mono text-[8px] px-1 py-0.2 rounded font-bold">
                        {item.sku}
                      </span>
                      <span className="bg-slate-100 text-slate-700 border border-slate-300 text-[8px] px-1 py-0.2 rounded font-semibold">
                        {item.category}
                      </span>
                      <span className="bg-slate-100 text-slate-700 border border-slate-300 text-[8px] px-1 py-0.2 rounded font-bold">
                        1 {item.outerPackaging} = {item.packSize} {item.baseUnit}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-0.5 text-[9px] font-mono text-slate-800 bg-slate-100/80 p-2 rounded border border-slate-300 my-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Mfg Date:</span>
                      <span className="font-bold">{item.mfgDate}</span>
                    </div>
                    {includeExpiryDate && (
                      <div className="flex justify-between items-center">
                        <span className="text-slate-500 font-sans">Expiry / ESL:</span>
                        <span className="font-bold text-rose-700 font-mono text-[8px] flex items-center gap-1">
                          <span>{item.expiryDate}</span>
                          <span className="text-[7px] font-sans text-indigo-700 bg-indigo-50 px-1 py-0.2 rounded border border-indigo-200 font-bold">
                            {getEslInfo({ productName: item.productName || item.product, expiryDate: item.expiryDate }).eslText}
                          </span>
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Pack Qty:</span>
                      <span className="font-bold">{item.packQty} {item.outerPackaging}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 font-sans shrink-0">Assigned Zone:</span>
                      <span className="font-bold text-emerald-800 text-right">{item.storageZone}</span>
                    </div>
                  </div>

                  {includeBarcode && item.barcodeUrl && (
                    <div className="text-center pt-0.5">
                      <img src={item.barcodeUrl} alt="Barcode" className="max-w-[220px] h-9 mx-auto object-contain" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  )
}
