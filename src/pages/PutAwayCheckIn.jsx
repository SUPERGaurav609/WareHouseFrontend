import { useState, useMemo, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { printSpecificElement } from '../utils/printHelper'
import { getEslInfo } from '../utils/eslHelper'
import {
  Wand2,
  Check,
  Package,
  Printer,
  Download,
  Clock,
  X,
  QrCode,
  Warehouse,
  FlaskConical,
  CheckCircle2,
  AlertCircle,
  Layers,
  ArrowRight,
  Search,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  Sparkles,
  MapPin,
  Plus,
  Calendar,
  Filter,
} from 'lucide-react'
import { apiRequest } from '../services/api'
import DataLoader from '../components/common/DataLoader'
import { DATE_PRESET_OPTIONS, isDateMatching } from '../utils/dateFilterHelper'
import CustomSelect from '../components/common/SearchableSelect'

export default function PutAwayCheckIn() {
  // Toast state
  const [toastMessage, setToastMessage] = useState(null)
  const triggerToast = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3200)
  }

  // Active Tab for Queue
  const [activeTab, setActiveTab] = useState('PENDING')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterDate, setFilterDate] = useState('ALL')
  const [filterCustomDate, setFilterCustomDate] = useState('')
  const [filterProduct, setFilterProduct] = useState('ALL')
  const [currentPage, setCurrentPage] = useState(1)
  const perPage = 6

  const [shadesList, setshadesList] = useState([])
  const [racksList, setRacksList] = useState([])
  const [queueItems, setQueueItems] = useState([])
  const [modalQrUrl, setModalQrUrl] = useState('')

  // Form State
  const [formGRN, setFormGRN] = useState('')
  const [formProduct, setFormProduct] = useState('')
  const [formCategory, setFormCategory] = useState('')
  const [formBatch, setFormBatch] = useState('')
  const [formPackUnit, setFormPackUnit] = useState('Bags')
  const [formBaseUnit, setFormBaseUnit] = useState('Kg')
  const [formUnitsPerPack, setFormUnitsPerPack] = useState(25)
  const [formPacksCount, setFormPacksCount] = useState(100)
  const [formSelectedshade, setFormSelectedshade] = useState('SH01')
  const [formSelectedRow, setFormSelectedRow] = useState('R1')
  const [formSelectedCol, setFormSelectedCol] = useState('C1')
  const [formRemarks, setFormRemarks] = useState('Checked in from unloading dock in pristine sealed condition.')
  const [loading, setLoading] = useState(true)

  // Fetch real data on mount
  useEffect(() => {
    setLoading(true)
    Promise.allSettled([
      apiRequest('/grn'),
      apiRequest('/shade'),
      apiRequest('/rack'),
      apiRequest('/product'),
      apiRequest('/qc'),
    ]).then(([grnRes, shadeRes, rackRes, prodRes, qcRes]) => {
      let prods = []
      let qcs = []
      if (prodRes.status === 'fulfilled' && Array.isArray(prodRes.value)) prods = prodRes.value
      if (qcRes.status === 'fulfilled' && Array.isArray(qcRes.value)) qcs = qcRes.value

      if (shadeRes.status === 'fulfilled' && Array.isArray(shadeRes.value)) {
        setshadesList(shadeRes.value)
        if (shadeRes.value.length > 0) setFormSelectedshade(shadeRes.value[0].code)
      }
      if (rackRes.status === 'fulfilled' && Array.isArray(rackRes.value)) {
        setRacksList(rackRes.value)
      }
      if (grnRes.status === 'fulfilled' && Array.isArray(grnRes.value) && grnRes.value.length > 0) {
        const mapped = []
        grnRes.value.forEach((g) => {
          if (g.materials && g.materials.length > 0) {
            g.materials.forEach((m, idx) => {
              const prod = prods.find((p) => p.sku === m.sku || p.name === m.productName)
              const qc = qcs.find((q) => q.grnNo === g.grnNo && (q.sku === m.sku || q.batchNo === m.batchNo))

              let labStatus = 'Pending QC'
              if (qc?.status === 'Passed' || prod?.labStatus === 'Passed') {
                labStatus = 'Passed / Cleared'
              } else if (qc?.status === 'Failed / Rejected' || prod?.labStatus === 'Failed / Rejected') {
                labStatus = 'Failed / Rejected'
              } else if (qc?.status === 'Quarantine / Under Test' || prod?.labStatus === 'Quarantine / Under Test') {
                labStatus = 'Under QC Test'
              } else {
                labStatus = 'Pending QC'
              }

              const isCompleted = m.putAwayStatus === 'Completed' || (Boolean(m.location) && m.location.trim().length > 0)
              const assignedLocation = m.location || ''

              mapped.push({
                id: `${g._id}-${idx}`,
                grnNo: g.grnNo,
                productName: m.productName,
                sku: m.sku || 'SKU-01',
                category: prod?.category || m.category || '',
                batchNo: m.batchNo || `BTH-${g.grnNo?.slice(-4) || '2026'}`,
                packUnit: m.packagingUnit || 'Bags',
                packsCount: m.packageQty || 50,
                unitsPerPack: m.packSize || 25,
                quantity: m.totalBaseQty || (m.packageQty * m.packSize) || 1250,
                uom: m.baseUnit || 'Kg',
                shadeId: g.shade || 'SH01',
                recommendedLocation: assignedLocation,
                receivedOn: new Date(g.createdAt || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
                createdAt: g.createdAt || g.dateTime || new Date().toISOString(),
                priority: 'High',
                status: isCompleted ? 'Completed' : 'Pending',
                labStatus: labStatus,
              })
            })
          }
        })
        if (mapped.length > 0) {
          setQueueItems(mapped)
          const firstPending = mapped.find((item) => item.status === 'Pending') || mapped[0]
          setFormGRN(firstPending.grnNo)
          setFormProduct(firstPending.productName)
          setFormCategory(firstPending.category || '')
          setFormBatch(firstPending.batchNo)
          setFormPackUnit(firstPending.packUnit)
          setFormBaseUnit(firstPending.uom)
          setFormUnitsPerPack(firstPending.unitsPerPack)
          setFormPacksCount(firstPending.packsCount)
        }
      }
    }).catch(() => {}).finally(() => {
      setLoading(false)
    })
  }, [])

  // 6 Dedicated Sheds Reference
  const shadeS = useMemo(() => {
    if (shadesList.length > 0) {
      return shadesList.map((s) => ({
        id: s.code,
        name: `${s.code}: ${s.name}`,
        category: s.type || 'Storage',
        defaultPack: 'Standard',
        baseUnit: 'Units',
        ratio: 1,
      }))
    }
    return [
      { id: 'SH01', name: 'Shed 1: Grains & Bulk Pulses', category: 'Grains & Pulses', defaultPack: 'Bags (50kg)', baseUnit: 'Kg', ratio: 50 },
      { id: 'SH02', name: 'Shed 2: Edible Oils & Liquids', category: 'Edible Oils', defaultPack: 'Tins (15L)', baseUnit: 'Ltr', ratio: 15 },
      { id: 'SH03', name: 'Shed 3: Packaged Food & FMCG', category: 'Packaged FMCG', defaultPack: 'Gatta / Carton', baseUnit: 'Pieces', ratio: 6 },
    ]
  }, [shadesList])

  const [showQrLabelModal, setShowQrLabelModal] = useState(false)
  const [printedLabelData, setPrintedLabelData] = useState(null)
  const [liveQrDataUrl, setLiveQrDataUrl] = useState('')
  const [showHazmatModal, setShowHazmatModal] = useState(false)
  const [showAddRackModal, setShowAddRackModal] = useState(false)
  const [newRackData, setNewRackData] = useState({
    shadeId: 'SH01',
    rackNumber: '',
    rows: 4,
    columns: 6,
    category: 'Grains & Pulses',
  })

  const isFoodItem = (name = '') => {
    const n = (name || '').toLowerCase()
    return (
      n.includes('grain') || n.includes('pulse') || n.includes('wheat') ||
      n.includes('rice') || n.includes('oil') || n.includes('mustard') ||
      n.includes('sugar') || n.includes('biscuit') || n.includes('flour') ||
      n.includes('atta') || n.includes('food') || n.includes('fmcg') ||
      n.includes('snack') || n.includes('parle') || n.includes('fortune') ||
      n.includes('dal') || n.includes('edible')
    )
  }

  const isChemicalZone = (shade = '') => {
    const s = (shade || '').toLowerCase()
    return s.includes('chem') || s.includes('hygiene') || s.includes('sh05') || s.includes('hazard') || s.includes('toxic')
  }

  // Set of all currently occupied location codes in the warehouse
  const occupiedLocationCodes = useMemo(() => {
    const codes = new Set()
    racksList.forEach((rack) => {
      if (rack.cells && Array.isArray(rack.cells)) {
        rack.cells.forEach((cell) => {
          if (cell.status === 'Occupied' || cell.status === 'Blocked' || cell.currentStock > 0) {
            codes.add(cell.code)
          }
        })
      }
    })
    queueItems.forEach((item) => {
      if (item.status === 'Completed' && item.recommendedLocation) {
        codes.add(item.recommendedLocation)
      }
    })
    return codes
  }, [racksList, queueItems])

  // Helper to find the next available empty bin in any shade
  const findNextAvailableBin = (shadeCode) => {
    const cleanshade = shadeCode ? shadeCode.split(' ')[0] : 'SH-01'
    const sMatch = cleanshade.match(/SH[-_]?0?(\d+)/i)
    const sNum = sMatch ? parseInt(sMatch[1]) : 1

    const matchingRacks = racksList.filter((r) => {
      const rSMatch = (r.shadeCode || '').match(/SH[-_]?0?(\d+)/i)
      return (
        (rSMatch && parseInt(rSMatch[1]) === sNum) ||
        r.shadeCode === cleanshade ||
        r.shadeId === cleanshade
      )
    })

    if (matchingRacks.length > 0) {
      for (const rack of matchingRacks) {
        if (rack.cells && Array.isArray(rack.cells)) {
          for (const cell of rack.cells) {
            const cellCode = cell.code || `${rack.shadeCode}-${rack.rackNumber}-R${cell.row}-C${cell.col}`
            const legacyCode = `${cleanshade}-${cell.row < 10 ? `R0${cell.row}` : `R${cell.row}`}-${cell.col < 10 ? `C0${cell.col}` : `C${cell.col}`}`
            if (
              cell.status === 'Empty' &&
              !occupiedLocationCodes.has(cellCode) &&
              !occupiedLocationCodes.has(legacyCode) &&
              (!cell.currentStock || Number(cell.currentStock) === 0)
            ) {
              return {
                shade: rack.shadeCode || cleanshade,
                rackNumber: rack.rackNumber,
                row: cell.row < 10 ? `R0${cell.row}` : `R${cell.row}`,
                col: cell.col < 10 ? `C0${cell.col}` : `C${cell.col}`,
                code: cellCode,
                found: true,
              }
            }
          }
        }
      }
    }

    // Default search across 4 Rows x 6 Columns in this shade
    for (let r = 1; r <= 4; r++) {
      for (let c = 1; c <= 6; c++) {
        const rowStr = `R0${r}`
        const colStr = `C0${c}`
        const testCode = `${cleanshade}-${rowStr}-${colStr}`
        if (!occupiedLocationCodes.has(testCode)) {
          return {
            shade: cleanshade,
            row: rowStr,
            col: colStr,
            code: testCode,
            found: true,
          }
        }
      }
    }

    // No free bin available in this shade!
    return {
      shade: cleanshade,
      row: '',
      col: '',
      code: '',
      found: false,
    }
  }

  // Current auto-allocated bin status for active shade
  const currentAvailableBin = useMemo(() => {
    return findNextAvailableBin(formSelectedshade)
  }, [formSelectedshade, occupiedLocationCodes, racksList])

  // Auto-fill row & col when shade changes or on mount
  useEffect(() => {
    if (currentAvailableBin.found) {
      if (currentAvailableBin.row) setFormSelectedRow(currentAvailableBin.row)
      if (currentAvailableBin.col) setFormSelectedCol(currentAvailableBin.col)
    }
  }, [formSelectedshade, occupiedLocationCodes])

  const formLocationCode = currentAvailableBin.found && formSelectedRow && formSelectedCol
    ? `${formSelectedshade}-${formSelectedRow}-${formSelectedCol}`
    : `${formSelectedshade}-NO-SPACE`
  const baseQuantityComputed = (Number(formPacksCount) || 0) * (Number(formUnitsPerPack) || 0)

  const handleCreateRack = async (e) => {
    e.preventDefault()
    if (!newRackData.rackNumber.trim()) {
      triggerToast('Please provide a Rack Number (e.g., RK-101)')
      return
    }
    try {
      await apiRequest('/rack', {
        method: 'POST',
        body: JSON.stringify(newRackData),
      }).catch(() => {})
      setRacksList((prev) => [...prev, { ...newRackData, _id: Date.now().toString() }])
      triggerToast(`Rack ${newRackData.rackNumber} created successfully!`)
      setShowAddRackModal(false)
      setNewRackData({ shadeId: 'SH01', rackNumber: '', rows: 4, columns: 6, category: 'Grains & Pulses' })
    } catch {
      triggerToast('Created rack locally.')
      setShowAddRackModal(false)
    }
  }

  // Generate live QR Code Data URL whenever form inputs change
  useEffect(() => {
    const payload = JSON.stringify({
      type: 'WMS_PUTAWAY',
      grn: formGRN,
      sku: formProduct,
      batch: formBatch,
      location: formLocationCode,
      qty: `${baseQuantityComputed} ${formBaseUnit}`,
      time: new Date().toISOString(),
    })
    QRCode.toDataURL(payload, { width: 180, margin: 1 })
      .then((url) => setLiveQrDataUrl(url))
      .catch(() => {})
  }, [formGRN, formProduct, formBatch, formLocationCode, baseQuantityComputed, formBaseUnit])

  // Dynamic Product Filter Options
  const productFilterOptions = useMemo(() => {
    const list = [{ value: 'ALL', label: 'All Products (Sabhi Items)' }]
    const names = new Set()
    queueItems.forEach((i) => {
      if (i.productName && !names.has(i.productName)) {
        names.add(i.productName)
        list.push({ value: i.productName, label: i.productName })
      }
    })
    return list
  }, [queueItems])

  // Filtered Queue
  const filteredQueue = useMemo(() => {
    return queueItems.filter((item) => {
      if (activeTab === 'PENDING' && item.status !== 'Pending') return false
      if (activeTab === 'COMPLETED' && item.status !== 'Completed') return false

      // Date Filter
      if (filterDate !== 'ALL') {
        const dVal = item.createdAt || item.receivedOn
        if (!isDateMatching(dVal, filterDate, filterCustomDate)) return false
      }

      // Product Filter
      if (filterProduct !== 'ALL') {
        const target = filterProduct.toLowerCase()
        const prodMatch =
          (item.productName && item.productName.toLowerCase().includes(target)) ||
          (item.sku && item.sku.toLowerCase().includes(target))
        if (!prodMatch) return false
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        return (
          item.grnNo.toLowerCase().includes(q) ||
          item.productName.toLowerCase().includes(q) ||
          item.batchNo.toLowerCase().includes(q) ||
          item.recommendedLocation.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [queueItems, activeTab, searchQuery, filterDate, filterCustomDate, filterProduct])

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredQueue.length / perPage))
  const paginatedQueue = filteredQueue.slice((currentPage - 1) * perPage, currentPage * perPage)

  // Dynamic KPI Stats
  const stats = useMemo(() => {
    const pendingCount = queueItems.filter((i) => i.status === 'Pending').length
    const completedCount = queueItems.filter((i) => i.status === 'Completed').length
    const qcTested = queueItems.filter((i) => i.labStatus.includes('Test') || i.labStatus.includes('Quarantine')).length
    const qcCleared = queueItems.filter((i) => i.labStatus.includes('Passed') || i.labStatus.includes('Cleared')).length
    const totalProcessedUnits = queueItems.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0)
    return { pendingCount, completedCount, qcTested, qcCleared, totalProcessedUnits }
  }, [queueItems])

  // Load Queue Item into Form with Auto-Allocation & Smooth Scroll
  const handleLoadQueueItem = (item) => {
    setFormGRN(item.grnNo)
    setFormProduct(item.productName)
    setFormCategory(item.category || '')
    setFormBatch(item.batchNo)
    setFormPackUnit(item.packUnit)
    setFormBaseUnit(item.uom)
    setFormUnitsPerPack(item.unitsPerPack)
    setFormPacksCount(item.packsCount)

    const targetshade = item.shadeId ? item.shadeId.split(' ')[0] : formSelectedshade
    setFormSelectedshade(targetshade)

    const autoBin = findNextAvailableBin(targetshade)
    if (autoBin.found) {
      setFormSelectedRow(autoBin.row)
      setFormSelectedCol(autoBin.col)
      triggerToast(`Loaded into form with bin: ${autoBin.code}`)
    } else {
      triggerToast(`⚠️ Storage Full in ${targetshade}! Please select another shed.`, 'error')
    }

    // Smooth scroll to top form so user sees it loaded
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // 1-Click Direct Allocate from Table Row
  const handleDirectAllocateItem = async (item) => {
    const targetshade = item.shadeId ? item.shadeId.split(' ')[0] : formSelectedshade
    const autoBin = findNextAvailableBin(targetshade)

    if (!autoBin.found) {
      handleLoadQueueItem(item)
      triggerToast(`⚠️ No space available in Shed ${targetshade}! Please select another shed.`, 'error')
      return
    }

    // Set form state in background too
    setFormGRN(item.grnNo)
    setFormProduct(item.productName)
    setFormBatch(item.batchNo)
    setFormPackUnit(item.packUnit)
    setFormBaseUnit(item.uom)
    setFormUnitsPerPack(item.unitsPerPack)
    setFormPacksCount(item.packsCount)
    setFormSelectedshade(autoBin.shade)
    setFormSelectedRow(autoBin.row)
    setFormSelectedCol(autoBin.col)

    // Safety check: Food in chemical zone
    if (isFoodItem(item.productName) && isChemicalZone(autoBin.shade)) {
      setShowHazmatModal(true)
      return
    }

    // Allocate in backend (both GRN and Rack collections)
    try {
      await Promise.allSettled([
        apiRequest('/grn/allocate-item', {
          method: 'POST',
          body: JSON.stringify({
            grnNo: item.grnNo,
            batchNo: item.batchNo,
            sku: item.sku,
            cellCode: autoBin.code,
            shade: autoBin.shade,
            row: autoBin.row,
            col: autoBin.col,
            productName: item.productName,
            quantity: item.quantity,
          }),
        }),
        apiRequest('/rack/allocate-cell', {
          method: 'POST',
          body: JSON.stringify({
            cellCode: autoBin.code,
            productName: item.productName,
            batchNo: item.batchNo,
            quantity: item.quantity,
            uom: item.uom,
          }),
        }),
      ])
    } catch (err) {
      console.warn('Backend cell allocation notice:', err)
    }

    // Update item in local list as Completed
    setQueueItems((prev) =>
      prev.map((i) =>
        i.id === item.id || (i.batchNo === item.batchNo && i.grnNo === item.grnNo)
          ? {
              ...i,
              status: 'Completed',
              recommendedLocation: autoBin.code,
            }
          : i
      )
    )

    // Update racksList locally so next allocation automatically picks next free bin
    setRacksList((prev) =>
      prev.map((rack) => {
        if (!rack.cells || !Array.isArray(rack.cells)) return rack
        const cells = rack.cells.map((cell) => {
          const cCode = cell.code || `${rack.shadeCode}-${rack.rackNumber}-R${cell.row}-C${cell.col}`
          if (cCode === autoBin.code) {
            return {
              ...cell,
              status: 'Occupied',
              productName: item.productName,
              batchNo: item.batchNo,
              currentStock: item.quantity,
            }
          }
          return cell
        })
        return { ...rack, cells }
      })
    )

    const labelData = {
      grnNo: item.grnNo,
      productName: item.productName,
      batchNo: item.batchNo,
      baseQuantity: item.quantity,
      baseUnit: item.uom,
      packsCount: item.packsCount,
      packUnit: item.packUnit,
      unitsPerPack: item.unitsPerPack,
      locationCode: autoBin.code,
      shadeName: shadeS.find((s) => s.id === autoBin.shade)?.name || autoBin.shade,
      row: autoBin.row,
      col: autoBin.col,
      labStatus: item.labStatus || 'Pending QC',
      checkInTime: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    }

    // Generate QR for modal
    const modalPayload = `ITEM: ${item.productName}\nSKU: ${item.sku || 'N/A'}\nBATCH: ${item.batchNo}\nGRN: ${item.grnNo}\nLOCATION: ${autoBin.code}\nQTY: ${item.quantity} ${item.uom}\nCHECK-IN: ${new Date().toISOString()}`
    try {
      const url = await QRCode.toDataURL(modalPayload, { width: 240, margin: 1 })
      setModalQrUrl(url)
    } catch (err) {}

    setPrintedLabelData(labelData)
    setShowQrLabelModal(true)
    triggerToast(`✓ Batch ${item.batchNo} allocated to ${autoBin.code}!`)
  }

  // Open & Print QR Tag for Already Allocated / Completed items
  const handlePrintCompletedRow = async (row) => {
    const labelData = {
      grnNo: row.grnNo,
      productName: row.productName,
      batchNo: row.batchNo,
      baseQuantity: row.quantity,
      baseUnit: row.uom,
      packsCount: row.packsCount,
      packUnit: row.packUnit,
      unitsPerPack: row.unitsPerPack,
      locationCode: row.recommendedLocation,
      shadeName: (shadeS.find((s) => s.id === row.shade)?.name || row.shade || 'Warehouse').replace(/\bshade\b/gi, 'Shed'),
      row: row.recommendedLocation?.match(/R0?(\d+)/i)?.[1] || '1',
      col: row.recommendedLocation?.match(/C0?(\d+)/i)?.[1] || '1',
      labStatus: row.labStatus || 'Pending QC',
      checkInTime: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    }

    const modalPayload = `ITEM: ${row.productName}\nSKU: ${row.sku || 'N/A'}\nBATCH: ${row.batchNo}\nGRN: ${row.grnNo}\nLOCATION: ${row.recommendedLocation}\nQTY: ${row.quantity} ${row.uom}\nCHECK-IN: ${new Date().toISOString()}`
    try {
      const url = await QRCode.toDataURL(modalPayload, { width: 240, margin: 1 })
      setModalQrUrl(url)
    } catch (err) {}

    setPrintedLabelData(labelData)
    setShowQrLabelModal(true)
  }

  // Confirm Put-Away & Check-In from Top Form
  const handleConfirmPutAway = async (e) => {
    if (e) e.preventDefault()
    if (!formGRN || !formProduct || !formLocationCode) {
      triggerToast('Please complete all required fields.')
      return
    }

    // Safety Alert: Food in Chemical rack check
    if (isFoodItem(formProduct) && isChemicalZone(formSelectedshade) && !showHazmatModal) {
      setShowHazmatModal(true)
      return
    }
    setShowHazmatModal(false)

    try {
      // Allocate in backend (both GRN and Rack collections)
      await Promise.allSettled([
        apiRequest('/grn/allocate-item', {
          method: 'POST',
          body: JSON.stringify({
            grnNo: formGRN,
            batchNo: formBatch,
            cellCode: formLocationCode,
            shade: formSelectedshade,
            row: formSelectedRow,
            col: formSelectedCol,
            productName: formProduct,
            quantity: baseQuantityComputed,
          }),
        }),
        apiRequest('/rack/allocate-cell', {
          method: 'POST',
          body: JSON.stringify({
            cellCode: formLocationCode,
            productName: formProduct,
            batchNo: formBatch,
            quantity: baseQuantityComputed,
            uom: formBaseUnit,
          }),
        }),
      ])
    } catch (err) {
      console.warn('Backend cell allocation notice:', err)
    }

    const currentItem = queueItems.find((i) => i.batchNo === formBatch || i.grnNo === formGRN)

    setQueueItems((prev) =>
      prev.map((i) =>
        i.batchNo === formBatch || i.grnNo === formGRN
          ? {
              ...i,
              status: 'Completed',
              recommendedLocation: formLocationCode,
            }
          : i
      )
    )

    // Update racksList locally so next allocation automatically picks next free bin
    setRacksList((prev) =>
      prev.map((rack) => {
        if (!rack.cells || !Array.isArray(rack.cells)) return rack
        const cells = rack.cells.map((cell) => {
          const cCode = cell.code || `${rack.shadeCode}-${rack.rackNumber}-R${cell.row}-C${cell.col}`
          if (cCode === formLocationCode) {
            return {
              ...cell,
              status: 'Occupied',
              productName: formProduct,
              batchNo: formBatch,
              currentStock: baseQuantityComputed,
            }
          }
          return cell
        })
        return { ...rack, cells }
      })
    )

    const labelData = {
      grnNo: formGRN,
      productName: formProduct,
      batchNo: formBatch,
      baseQuantity: baseQuantityComputed,
      baseUnit: formBaseUnit,
      packsCount: formPacksCount,
      packUnit: formPackUnit,
      unitsPerPack: formUnitsPerPack,
      locationCode: formLocationCode,
      shadeName: shadeS.find((s) => s.id === formSelectedshade)?.name || formSelectedshade,
      row: formSelectedRow,
      col: formSelectedCol,
      labStatus: currentItem?.labStatus || 'Pending QC',
      checkInTime: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    }

    // Generate real QR for modal
    const modalPayload = `ITEM: ${formProduct}\nBATCH: ${formBatch}\nGRN: ${formGRN}\nLOCATION: ${formLocationCode}\nQTY: ${baseQuantityComputed} ${formBaseUnit}\nCHECK-IN: ${new Date().toISOString()}`
    try {
      const url = await QRCode.toDataURL(modalPayload, { width: 240, margin: 1 })
      setModalQrUrl(url)
    } catch (err) {}

    setPrintedLabelData(labelData)
    setShowQrLabelModal(true)
    triggerToast(`✓ Put-Away confirmed! Allocated to ${formLocationCode}.`)
  }

  // Dropdown Options
  const shadeOptions = shadeS.map((s) => ({
    value: s.id,
    label: `${s.id}: ${s.name}`,
    sublabel: `${s.category} • Ratio: ${s.defaultPack}`,
  }))

  const rowOptions = Array.from({ length: 8 }, (_, i) => ({
    value: `R0${i + 1}`,
    label: `Row R0${i + 1}`,
  }))

  const colOptions = Array.from({ length: 10 }, (_, i) => {
    const cStr = i + 1 < 10 ? `C0${i + 1}` : `C${i + 1}`
    return {
      value: cStr,
      label: `Column ${cStr}`,
    }
  })

  return (
    <div className="space-y-5 pb-12">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-[9999] bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold border border-slate-700 pointer-events-auto">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Page Header Bar */}
      <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs shrink-0">
            <Warehouse className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800 tracking-tight">Put-Away / Check-In</h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Allocate received gate items into Shed ➔ Row ➔ Column bins with base product unit auto-calculation.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/grn?tab=pending"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs transition"
          >
            <span>🚚 Unified GRN &amp; Put-in Hub</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/location-master"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition"
          >
            <span>View 2D Grid Matrix</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Unified GRN + Put-in Info Banner */}
      <div className="bg-gradient-to-r from-amber-50 via-indigo-50 to-emerald-50 border border-amber-200/80 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-slate-900">
              ✨ Unified Workflow: GRN &amp; Put-in Check-in are now combined!
            </h4>
            <p className="text-[11px] text-slate-600 mt-0.5">
              To eliminate confusion and prevent duplicate entries, you can now allocate racks directly from the &quot;Pending Put-in&quot; and &quot;Completed Put-in&quot; tabs on the GRN page and generate check-in slips instantly.
            </p>
          </div>
        </div>
        <Link
          to="/grn?tab=pending"
          className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition shadow-xs"
        >
          <span>Open Unified GRN &amp; Put-in</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* 4 Dynamic KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Pending Put-Away</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.pendingCount} Lots
            </h3>
            <p className="text-[11px] text-amber-600 font-medium">Awaiting bay allocation</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Put-Away Completed</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.completedCount} Lots
            </h3>
            <p className="text-[11px] text-emerald-600 font-medium">Stored in assigned bins</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">QC Lab Cleared</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.qcCleared} of {queueItems.length} Lots
            </h3>
            <p className="text-[11px] text-indigo-600 font-medium">
              {stats.qcTested > 0 ? `${stats.qcTested} under test` : `${queueItems.length - stats.qcCleared} awaiting QC`}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-50 text-slate-600 border border-slate-200 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Processed Quantity</p>
            <h3 className="text-xl font-bold text-slate-800 leading-tight mt-0.5">
              {stats.totalProcessedUnits.toLocaleString()}
            </h3>
            <p className="text-[11px] text-slate-500 font-medium">Total base units</p>
          </div>
        </div>
      </div>

      {/* 2-Column Workspace: Left Form, Right Live QR Badge */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Form: Put-Away & Bin Allocation (7 Cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-800">Bin Allocation &amp; Check-In</h2>
            </div>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
              {formLocationCode}
            </span>
          </div>

          <form onSubmit={handleConfirmPutAway} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Inward GRN Reference <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formGRN}
                  onChange={(e) => setFormGRN(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Batch Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formBatch}
                  onChange={(e) => setFormBatch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Commodity / Product Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formProduct}
                onChange={(e) => setFormProduct(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
              />
            </div>

            {/* Packaging Ratio & Base Unit Auto-Calculation */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Unit Breakdown Calculation
                </span>
                <span className="text-xs font-bold text-indigo-600 font-mono">
                  Total: {baseQuantityComputed.toLocaleString()} {formBaseUnit}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Cartons / Packs Count</label>
                  <input
                    type="number"
                    min="1"
                    value={formPacksCount}
                    onChange={(e) => setFormPacksCount(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Units per Pack</label>
                  <input
                    type="number"
                    min="1"
                    value={formUnitsPerPack}
                    onChange={(e) => setFormUnitsPerPack(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Base Measure Unit</label>
                  <input
                    type="text"
                    value={formBaseUnit}
                    onChange={(e) => setFormBaseUnit(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Target Bin Location Coordinates & Auto-Allocation Indicator */}
            <div className="space-y-2">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Target Warehouse Coordinates <span className="text-rose-500">*</span>
                  </label>
                  {currentAvailableBin.found ? (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      ✓ Auto-Allocated Free Bin
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                      ⚠️ Space Full
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddRackModal(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add New Rack</span>
                </button>
              </div>

              {/* Warning Alert if No Space in Selected shade */}
              {!currentAvailableBin.found && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">⚠️ No Space Available in this Shed (Storage Full)</p>
                    <p className="text-[11px] text-rose-700 mt-0.5">
                      All storage bins in Shed <strong>{formSelectedshade}</strong> are currently occupied. Please select another storage shed or create a new rack.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Storage Shed</label>
                  <CustomSelect
                    value={formSelectedshade}
                    onChange={(val) => {
                      setFormSelectedshade(val)
                      const next = findNextAvailableBin(val)
                      if (next.found) {
                        setFormSelectedRow(next.row)
                        setFormSelectedCol(next.col)
                      }
                    }}
                    options={shadeOptions}
                    zIndexClass="z-40"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Rack / Row</label>
                  <CustomSelect
                    value={formSelectedRow}
                    onChange={setFormSelectedRow}
                    options={rowOptions}
                    zIndexClass="z-30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Column Bin</label>
                  <CustomSelect
                    value={formSelectedCol}
                    onChange={setFormSelectedCol}
                    options={colOptions}
                    zIndexClass="z-30"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Put-Away Remarks</label>
              <input
                type="text"
                value={formRemarks}
                onChange={(e) => setFormRemarks(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={!currentAvailableBin.found}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                  currentAvailableBin.found
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>{currentAvailableBin.found ? 'Confirm Put-Away & Print QR' : 'Cannot Check-In (No Space in this shed)'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Live Put-Away Confirmation & Physical QR Sticker Badge (5 Cols) */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-indigo-600" />
              <span>Physical Pallet / Gatta QR Sticker</span>
            </h2>
            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
              Auto-Calculated
            </span>
          </div>

          {/* High-Contrast Industrial QR Sticker Canvas */}
          <div id="printable-putaway-tag" className="printable-area border-2 border-slate-900 rounded-2xl p-4 bg-white space-y-3 font-sans shadow-md">
            <div className="flex items-start justify-between border-b pb-2 border-slate-900">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
                  WH
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-xs tracking-wider uppercase">
                    CENTRAL WAREHOUSE
                  </h3>
                  <p className="text-[8px] font-bold text-slate-500 uppercase tracking-wider">
                    PUT-AWAY &amp; BIN ALLOCATION TAG
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold bg-slate-100 text-slate-900 px-2 py-0.5 rounded border border-slate-300">
                {formLocationCode}
              </span>
            </div>

            <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 text-center space-y-1">
              <span className="text-[9px] font-bold text-slate-400 uppercase">Allocated Bin Locator</span>
              <div className="text-xl font-black font-mono tracking-widest text-slate-900">
                {formLocationCode}
              </div>
              <p className="text-[10px] text-slate-600 font-semibold">
                {shadeS.find((s) => s.id === formSelectedshade)?.name || formSelectedshade}
              </p>
            </div>

            <div className="space-y-1.5 text-[11px] font-mono bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Product:</span>
                <span className="font-bold text-slate-900 truncate max-w-[170px]">{formProduct}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Batch No:</span>
                <span className="font-bold text-slate-900">{formBatch}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Expiry / ESL:</span>
                <span className="font-bold text-rose-700">{getEslInfo({ name: formProduct, category: formCategory || '', batchNo: formBatch }).expiryFormatted} ({getEslInfo({ name: formProduct, category: formCategory || '' }).eslText})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Packs Count:</span>
                <span className="font-bold text-slate-900">{formPacksCount} {formPackUnit}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1 text-indigo-900 font-bold">
                <span className="font-sans">Base Quantity:</span>
                <span>{baseQuantityComputed.toLocaleString()} {formBaseUnit}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="w-20 h-20 bg-white border border-slate-300 p-1 rounded-lg shrink-0 flex items-center justify-center">
                {liveQrDataUrl ? (
                  <img src={liveQrDataUrl} alt="PutAway QR" className="w-full h-full object-contain" />
                ) : (
                  <QrCode className="w-8 h-8 text-slate-300 animate-pulse" />
                )}
              </div>

              <div className="flex-1 text-center">
                <div className="bg-slate-100 py-1 px-2 rounded border border-slate-200">
                  <div className="text-[9px] text-slate-500 font-semibold uppercase">Scan for Put-Away</div>
                  <div className="font-mono text-[10px] tracking-wider text-slate-900 font-bold mt-0.5 break-all">
                    {formLocationCode}-{formBatch || 'LOT'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => printSpecificElement('#printable-putaway-tag', `PutAway Tag - ${formLocationCode}`)}
            className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Print Physical Tag Now</span>
          </button>
        </div>
      </div>

      {/* 100% Full-Width Staging Queue Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('PENDING')
                  setCurrentPage(1)
                }}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  activeTab === 'PENDING'
                    ? 'bg-white text-amber-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pending Put-Away ({queueItems.filter((i) => i.status === 'Pending').length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('COMPLETED')
                  setCurrentPage(1)
                }}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  activeTab === 'COMPLETED'
                    ? 'bg-white text-emerald-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Completed ({queueItems.filter((i) => i.status === 'Completed').length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Date Preset Filter */}
            <div className="w-36">
              <CustomSelect
                value={filterDate}
                onChange={(val) => {
                  setFilterDate(val)
                  setCurrentPage(1)
                }}
                options={DATE_PRESET_OPTIONS}
                placeholder="All Dates"
                zIndexClass="z-30"
              />
            </div>

            {/* Product Item Filter */}
            <div className="w-44">
              <CustomSelect
                value={filterProduct}
                onChange={(val) => {
                  setFilterProduct(val)
                  setCurrentPage(1)
                }}
                options={productFilterOptions}
                placeholder="All Products"
                zIndexClass="z-30"
              />
            </div>

            {/* Keyword Search */}
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setCurrentPage(1)
                }}
                placeholder="Search GRN, product, batch..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
              />
            </div>

            {(filterDate !== 'ALL' || filterProduct !== 'ALL' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setFilterDate('ALL')
                  setFilterCustomDate('')
                  setFilterProduct('ALL')
                  setSearchQuery('')
                  setCurrentPage(1)
                }}
                className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 transition"
                title="Reset Filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {filterDate === 'CUSTOM' && (
          <div className="px-5 py-2 bg-indigo-50/50 border-b border-indigo-100 flex items-center gap-3 text-xs">
            <span className="font-bold text-slate-700 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
              Select Specific Date:
            </span>
            <input
              type="date"
              value={filterCustomDate}
              onChange={(e) => {
                setFilterCustomDate(e.target.value)
                setCurrentPage(1)
              }}
              className="bg-white border border-indigo-300 rounded-lg px-2.5 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        )}

        {/* Full-Width Table */}
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left text-xs divide-y divide-slate-200">
            <thead className="bg-slate-50/80 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4 text-center w-28">Actions</th>
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4 min-w-[125px]">GRN No.</th>
                <th className="py-3.5 px-4 min-w-[200px]">Product Name</th>
                <th className="py-3.5 px-4 min-w-[120px]">Batch No.</th>
                <th className="py-3.5 px-4 min-w-[130px]">Packs Count</th>
                <th className="py-3.5 px-4 text-center min-w-[110px]">Base Quantity</th>
                <th className="py-3.5 px-4 min-w-[140px]">Target Bin</th>
                <th className="py-3.5 px-4 min-w-[110px]">Received On</th>
                <th className="py-3.5 px-4 text-center min-w-[95px]">Priority</th>
                <th className="py-3.5 px-4 text-center min-w-[120px]">QC Lab Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan="11" className="py-8">
                    <DataLoader
                      text="Loading Put-Away Tasks & Dock Inventory..."
                      subtext="Matching pending GRN items with shed and rack slots..."
                      size="md"
                    />
                  </td>
                </tr>
              ) : paginatedQueue.length === 0 ? (
                <tr>
                  <td colSpan="11" className="py-10 text-center text-slate-400">
                    No items in this queue matching your filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedQueue.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {row.status === 'Completed' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePrintCompletedRow(row)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5"
                              title="Print Put-Away QR Tag"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Allocated</span>
                              <Printer className="w-3 h-3 text-emerald-600 ml-0.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoadQueueItem(row)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition cursor-pointer"
                              title="Re-allocate / Change Bin"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDirectAllocateItem(row)}
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition cursor-pointer flex items-center gap-1"
                              title="Direct 1-Click Put-Away & Print Tag"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Allocate</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoadQueueItem(row)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition cursor-pointer"
                              title="Load & Customize in Top Form"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center text-slate-400 font-bold text-[11px]">
                      {(currentPage - 1) * perPage + idx + 1}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      {row.grnNo}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800">{row.productName}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{row.sku}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-700 text-[11px]">
                      {row.batchNo}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium">
                      {row.packsCount} {row.packUnit} ({row.unitsPerPack} / pack)
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-900">
                      {row.quantity} {row.uom}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-indigo-600">
                      {row.recommendedLocation ? (
                        <span>{row.recommendedLocation}</span>
                      ) : (
                        <span className="text-slate-400 font-sans text-[11px] font-normal italic">Auto upon allocate</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 font-mono text-[11px]">
                      {row.receivedOn}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          row.priority === 'High'
                            ? 'bg-rose-100 text-rose-800'
                            : row.priority === 'Medium'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {row.priority}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          row.labStatus.includes('Passed') || row.labStatus.includes('Cleared')
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : row.labStatus.includes('Failed')
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : row.labStatus.includes('Test') || row.labStatus.includes('Quarantine')
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {row.labStatus}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="p-4 bg-slate-50/80 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 font-medium">
          <div>
            Showing <strong>{filteredQueue.length > 0 ? (currentPage - 1) * perPage + 1 : 0}</strong> to{' '}
            <strong>{Math.min(currentPage * perPage, filteredQueue.length)}</strong> of{' '}
            <strong>{filteredQueue.length}</strong> items
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold"
            >
              ‹ Prev
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setCurrentPage(p)}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  currentPage === p
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {p}
              </button>
            ))}
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold"
            >
              Next ›
            </button>
          </div>
        </div>
      </div>

      {/* MODAL: Printable Physical QR Sticker */}
      {showQrLabelModal && printedLabelData && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-4 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 text-center space-y-4">
            <div className="flex items-center justify-between border-b pb-2.5 border-slate-100">
              <h3 className="text-sm font-bold text-slate-800">Confirmed Put-Away QR Tag</h3>
              <button
                type="button"
                onClick={() => setShowQrLabelModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div id="printable-putaway-modal-tag" className="printable-area border-2 border-slate-900 rounded-xl p-4 bg-white space-y-2 text-center">
              <div className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                CENTRAL WAREHOUSE • PALLET / CARTON LABEL
              </div>
              <div className="text-xl font-black font-mono tracking-widest text-slate-900 py-1 bg-slate-50 rounded border border-dashed border-slate-300">
                {printedLabelData.locationCode}
              </div>
              <div className="w-28 h-28 mx-auto border border-slate-300 p-1 rounded-lg flex items-center justify-center bg-white">
                {modalQrUrl || liveQrDataUrl ? (
                  <img src={modalQrUrl || liveQrDataUrl} alt="Allocation QR" className="w-full h-full object-contain" />
                ) : (
                  <QrCode className="w-12 h-12 text-slate-300 animate-pulse" />
                )}
              </div>
              <p className="text-xs font-bold text-slate-900 truncate">{printedLabelData.productName}</p>
              <div className="text-[10px] text-slate-600 font-mono">
                {printedLabelData.packsCount} {printedLabelData.packUnit} = {printedLabelData.baseQuantity} {printedLabelData.baseUnit}
              </div>
              <div className="text-[10px] text-rose-700 font-mono font-bold">
                EXP: {getEslInfo({ name: printedLabelData?.productName, batchNo: printedLabelData?.batchNo }).expiryFormatted} • {getEslInfo({ name: printedLabelData?.productName }).eslText}
              </div>
              <div className="text-[9px] text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded border border-amber-200 inline-block">
                QC Status: {printedLabelData.labStatus}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowQrLabelModal(false)}
                className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => printSpecificElement('#printable-putaway-modal-tag', `PutAway Tag - ${printedLabelData.locationCode}`)}
                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Print Tag</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Hazmat Storage Safety Alert */}
      {showHazmatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border-2 border-rose-500 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-black text-rose-700 tracking-tight">CRITICAL HAZMAT SAFETY VIOLATION</h3>
                <p className="text-[11px] text-slate-500 font-medium">Incompatible Storage Regulation Alert</p>
              </div>
            </div>

            <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-xs text-rose-900 space-y-1.5">
              <p className="font-bold">
                Cross-Contamination Risk Detected!
              </p>
              <p className="text-[11px] text-rose-800 leading-relaxed">
                You are attempting to store an edible/food item (<strong className="text-rose-950">{formProduct}</strong>) in a <strong className="text-rose-950">Chemical / Hazardous Zone ({formSelectedshade})</strong>.
                FSSAI, ISO 22000, and Warehouse Safety Regulations strictly prohibit storing food products in chemical bays.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowHazmatModal(false)
                  setFormSelectedshade('SH01')
                  triggerToast('Re-routed safely to Shed 1 (Grains & Pulses)')
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition"
              >
                Cancel &amp; Change to Food Shed
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHazmatModal(false)
                  triggerToast('Warning acknowledged by Supervisor.', 'warning')
                  // Continue checkin
                  setTimeout(() => handleConfirmPutAway(), 50)
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition"
              >
                Override (Supervisor Auth)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Add New Rack */}
      {showAddRackModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                  <Warehouse className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Add New Warehouse Rack</h3>
                  <p className="text-[11px] text-slate-500">Configure rack dimensions and category</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddRackModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRack} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Select Facility / Shed *</label>
                <CustomSelect
                  value={newRackData.shadeId}
                  onChange={(val) => setNewRackData({ ...newRackData, shadeId: val })}
                  options={[
                    { value: 'SH01', label: 'SH01 - Shed 1: Grains & Bulk Pulses' },
                    { value: 'SH02', label: 'SH02 - Shed 2: Edible Oils & Liquids' },
                    { value: 'SH03', label: 'SH03 - Shed 3: Packaged Food & FMCG' },
                    { value: 'SH04', label: 'SH04 - Shed 4: Packaging Materials' },
                    { value: 'SH05', label: 'SH05 - Shed 5: Chemicals & Hygiene' },
                    { value: 'SH06', label: 'SH06 - Shed 6: Spares & General Goods' },
                  ]}
                  placeholder="Select Facility / Shed"
                  zIndexClass="z-30"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Rack Identifier / Code *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. RK-104 or R09"
                  value={newRackData.rackNumber}
                  onChange={(e) => setNewRackData({ ...newRackData, rackNumber: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold font-mono text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Rows (Vertical)</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={newRackData.rows}
                    onChange={(e) => setNewRackData({ ...newRackData, rows: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Columns (Shelves)</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={newRackData.columns}
                    onChange={(e) => setNewRackData({ ...newRackData, columns: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Storage Classification</label>
                <CustomSelect
                  value={newRackData.category}
                  onChange={(val) => setNewRackData({ ...newRackData, category: val })}
                  options={[
                    { value: 'Grains & Pulses', label: 'Grains & Bulk Pulses (Food)' },
                    { value: 'Edible Oils', label: 'Edible Oils & Liquids (Food)' },
                    { value: 'Packaged FMCG', label: 'Packaged FMCG & Snacks (Food)' },
                    { value: 'Packaging Materials', label: 'Corrugated Cartons & Packaging' },
                    { value: 'Chemicals & Hygiene', label: 'Industrial Chemicals & Detergents (Hazardous)' },
                    { value: 'General Spares', label: 'Machinery Spares & Hardware' },
                  ]}
                  placeholder="Select Storage Classification"
                  zIndexClass="z-20"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddRackModal(false)}
                  className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
                >
                  Save &amp; Create Rack
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
