import React, { useState, useRef, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  FileSpreadsheet,
  MessageSquareText,
  Sparkles,
  Upload,
  Download,
  Check,
  AlertTriangle,
  Trash2,
  Loader2,
  Lock,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  FileArchive,
  Image as ImageIcon,
  SlidersHorizontal,
  FolderOpen,
  Search,
  RefreshCw,
  ChevronRight,
  HardDrive,
  FileText,
} from 'lucide-react';
import { toast } from 'sonner';
import { Currency, Product } from '../../types';
import { PLATFORM_CATEGORIES, matchPlatformCategory } from '../../data/platformCategories';
import {
  clearDriveAccessToken,
  connectGoogleDriveWithPopup,
  getAuthHeaders,
  getDriveAccessToken,
} from '../../firebase';
import {
  DriveAuthExpiredError,
  DriveCatalogItem,
  DriveFolderRef,
  downloadDriveItemAsFile,
  findGestorFolders,
  formatDriveBytes,
  listDriveFolderContents,
} from '../../utils/googleDriveCatalog';
import {
  CatalogColumnField,
  CatalogColumnMapping,
  ImportSourceFormat,
  ImportedProductDraft,
  TabularSheetData,
  parseCatalogFile,
  parseWhatsAppCatalogText,
  remapTabularRowsToDrafts,
  revalidateDraftList,
  downloadExcelCatalogTemplate,
  downloadCsvCatalogTemplate,
  exportDraftsToExcel,
  exportDraftsToCsv,
  normalizeCurrency,
} from '../../utils/productCatalogImporter';
import { calculateProtectedFloorPrice, roundToCurrency } from '../../utils/financialPricingAlgorithm';

export interface BulkImportProgress {
  current: number;
  total: number;
  message: string;
  percent: number;
}

interface BulkProductImporterModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeId: string;
  defaultCurrency?: Currency;
  defaultProtectedMargin?: number;
  existingProductNames?: string[];
  canUseAi?: boolean;
  onImportProducts: (
    products: Product[],
    onProgress?: (progress: BulkImportProgress) => void
  ) => Promise<void>;
}

const WHATSAPP_SAMPLE_TEXT = `🍗 Pollo Cuarto de Muslo 10lb - $3,400 CUP stock 25
🫒 Aceite Vegetal 1L - 950 CUP
🍚 Arroz Criollo 5lb - $1,150 CUP costo 920
🧼 Jabón de Baño x4 - 4.50 USD`;

const COLUMN_FIELD_LABELS: Array<{ key: CatalogColumnField; label: string }> = [
  { key: 'name', label: 'Nombre *' },
  { key: 'price', label: 'Precio *' },
  { key: 'cost', label: 'Costo' },
  { key: 'currency', label: 'Moneda' },
  { key: 'stock', label: 'Stock' },
  { key: 'category', label: 'Categoría' },
  { key: 'weightContent', label: 'Peso / Formato' },
  { key: 'sku', label: 'SKU / Código' },
  { key: 'description', label: 'Descripción' },
  { key: 'image', label: 'Imagen URL' },
];

export default function BulkProductImporterModal({
  isOpen,
  onClose,
  storeId,
  defaultCurrency = 'CUP',
  defaultProtectedMargin = 20,
  existingProductNames = [],
  canUseAi = false,
  onImportProducts,
}: BulkProductImporterModalProps) {
  const [inputMode, setInputMode] = useState<'whatsapp_export' | 'file' | 'drive' | 'whatsapp'>('whatsapp_export');
  const [rawText, setRawText] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>(defaultCurrency);
  const [drafts, setDrafts] = useState<ImportedProductDraft[]>([]);
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [isParsing, setIsParsing] = useState(false);
  const [parsingStatus, setParsingStatus] = useState('');
  const [isAiParsing, setIsAiParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [importProgress, setImportProgress] = useState<BulkImportProgress | null>(null);

  // Estado para adaptar cualquier estructura tabular (Excel/CSV/JSON)
  const [detectedFormat, setDetectedFormat] = useState<ImportSourceFormat>('excel');
  const [detectedColumns, setDetectedColumns] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<CatalogColumnMapping>({});
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [sheets, setSheets] = useState<TabularSheetData[]>([]);
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [mediaStats, setMediaStats] = useState<{
    zipImagesFound: number;
    zipImagesAttached: number;
    chatFileName?: string;
    messagesParsed?: number;
  } | null>(null);
  const [rawChatTextForAi, setRawChatTextForAi] = useState('');
  const [visiblePreviewCount, setVisiblePreviewCount] = useState(60);
  const [failedPreviewImages, setFailedPreviewImages] = useState<Set<string>>(() => new Set());

  // Estado de Google Drive (token únicamente en memoria vía src/firebase.ts)
  const [driveToken, setDriveToken] = useState<string | null>(() => getDriveAccessToken());
  const [driveAccountLabel, setDriveAccountLabel] = useState('');
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveBreadcrumbs, setDriveBreadcrumbs] = useState<DriveFolderRef[]>([{ id: 'root', name: 'Mi Unidad' }]);
  const [gestorFolders, setGestorFolders] = useState<DriveFolderRef[]>([]);
  const [driveItems, setDriveItems] = useState<DriveCatalogItem[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [downloadingDriveId, setDownloadingDriveId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const whatsappZipInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      const memToken = getDriveAccessToken();
      setDriveToken(memToken);
      if (!memToken) {
        setDriveItems([]);
        setDriveAccountLabel('');
      }
    }
  }, [isOpen]);

  const resetModalState = () => {
    setStep('input');
    setDrafts([]);
    setRawText('');
    setIsParsing(false);
    setParsingStatus('');
    setIsAiParsing(false);
    setIsSaving(false);
    setDetectedColumns([]);
    setColumnMapping({});
    setRawRows([]);
    setSheets([]);
    setActiveSheetName('');
    setShowColumnMapper(false);
    setMediaStats(null);
    setRawChatTextForAi('');
    setDriveError(null);
    setDriveSearch('');
    setDownloadingDriveId(null);
    setVisiblePreviewCount(60);
    setFailedPreviewImages(new Set());
  };

  const handleClose = () => {
    if (isSaving) return;
    resetModalState();
    onClose();
  };

  const applyValidation = (items: ImportedProductDraft[]) => {
    return revalidateDraftList(items, existingProductNames, defaultProtectedMargin);
  };

  const applyTabularSheet = (
    rowsToMap: Record<string, unknown>[],
    mapping: CatalogColumnMapping,
    format: ImportSourceFormat
  ) => {
    const remapped = remapTabularRowsToDrafts(
      rowsToMap,
      mapping,
      format,
      selectedCurrency,
      existingProductNames,
      defaultProtectedMargin
    );
    setDrafts(remapped);
  };

  const processImportedFile = async (file: File) => {
    setIsParsing(true);
    setParsingStatus(`Leyendo ${file.name}...`);
    try {
      const result = await parseCatalogFile(
        file,
        selectedCurrency,
        existingProductNames,
        defaultProtectedMargin,
        (status) => setParsingStatus(status)
      );

      setDetectedFormat(result.detectedFormat);
      setDetectedColumns(result.detectedColumns || []);
      setColumnMapping(result.columnMapping || {});
      setRawRows(result.rawRows || []);
      setSheets(result.sheets || []);
      setActiveSheetName(result.activeSheetName || '');
      setMediaStats(result.mediaStats || null);
      setRawChatTextForAi(result.rawChatTextForAi || '');

      const hasTabular = Boolean(result.rawRows && result.rawRows.length > 0 && result.detectedColumns?.length);
      if (result.drafts.length === 0 && !hasTabular) {
        if (result.rawChatTextForAi) {
          setRawText(result.rawChatTextForAi);
          setInputMode('whatsapp');
          toast.info(
            canUseAi
              ? 'Cargamos el texto del chat. Usa "Ordenar Texto Enredado con IA" para extraer productos desordenados.'
              : 'No se detectaron precios claros en el archivo. Revisa el texto cargado y ajusta el formato.'
          );
          return;
        }
        toast.error('No se detectaron productos válidos en ese archivo. Verifica las hojas/columnas o prueba la plantilla.');
        return;
      }

      setDrafts(result.drafts);
      setVisiblePreviewCount(60);
      setFailedPreviewImages(new Set());
      // Si se detectaron filas pero faltó mapear precio o nombre, abrir automáticamente el mapeador visual
      setShowColumnMapper(
        Boolean(hasTabular && (!result.columnMapping?.name || !result.columnMapping?.price || result.drafts.length === 0))
      );
      setStep('preview');

      if (result.detectedFormat === 'whatsapp_zip') {
        const imgCount = result.mediaStats?.zipImagesAttached || 0;
        toast.success(
          `WhatsApp ZIP procesado: ${result.drafts.length} productos detectados y ${imgCount} fotos vinculadas.`
        );
      } else {
        toast.success(
          `Se detectaron ${result.drafts.length} productos desde ${result.detectedFormat.toUpperCase()}. Puedes ajustar columnas o precios antes de guardar.`
        );
      }
    } catch (err: any) {
      const errName = String(err?.name || '');
      const errMsg = String(err?.message || '');
      const isFileUnreadable =
        errName === 'NotFoundError' ||
        errName === 'NotReadableError' ||
        /could not be found|not readable|permission/i.test(errMsg);

      if (isFileUnreadable) {
        console.warn('No se pudo acceder al archivo seleccionado:', errMsg || errName);
        toast.error(
          'El archivo ya no está accesible o se movió. Descárgalo o guárdalo localmente en tu dispositivo (ej. Descargas) y vuelve a seleccionarlo.'
        );
      } else {
        console.error('Error parseando archivo de catálogo:', err);
        toast.error(err?.message || 'No se pudo leer el archivo seleccionado.');
      }
    } finally {
      setIsParsing(false);
      setParsingStatus('');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) {
      input.value = '';
      return;
    }

    setIsParsing(true);
    setParsingStatus(`Leyendo "${file.name}" en memoria...`);

    let safeFile: File = file;
    try {
      // Leer los bytes en memoria antes de limpiar input.value para evitar NotFoundError
      // en navegadores móviles/WebView o selectores de nube que invalidan el handle.
      const bytes = await file.arrayBuffer();
      safeFile = new File([bytes], file.name, {
        type: file.type,
        lastModified: file.lastModified,
      });
    } catch (readErr: any) {
      const readName = String(readErr?.name || '');
      const readMsg = String(readErr?.message || '');
      console.warn('No se pudo leer el archivo seleccionado antes de procesarlo:', readMsg || readName);
      input.value = '';
      setIsParsing(false);
      setParsingStatus('');
      toast.error(
        'No se pudo leer el archivo seleccionado. Si está en la nube o fue movido, descárgalo a tu dispositivo y vuelve a intentarlo.'
      );
      return;
    } finally {
      input.value = '';
    }

    await processImportedFile(safeFile);
  };

  const loadDriveDirectory = async (
    tokenToUse: string,
    breadcrumbs: DriveFolderRef[],
    searchQuery = ''
  ) => {
    const activeFolder = breadcrumbs[breadcrumbs.length - 1] || { id: 'root', name: 'Mi Unidad' };
    setIsLoadingDrive(true);
    setDriveError(null);
    try {
      const items = await listDriveFolderContents(tokenToUse, {
        folderId: activeFolder.id,
        searchQuery,
      });
      setDriveBreadcrumbs(breadcrumbs);
      setDriveItems(items);
    } catch (err: any) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setDriveToken(null);
        setDriveItems([]);
        setDriveError('Tu autorización de Google Drive caducó. Vuelve a conectar tu cuenta para continuar.');
      } else {
        setDriveError(err?.message || 'No se pudo cargar el contenido de Google Drive.');
      }
    } finally {
      setIsLoadingDrive(false);
    }
  };

  const handleConnectGoogleDrive = async () => {
    setIsConnectingDrive(true);
    setDriveError(null);
    try {
      const authResult = await connectGoogleDriveWithPopup();
      if (!authResult) return;

      setDriveToken(authResult.accessToken);
      setDriveAccountLabel(authResult.userEmail || authResult.userName);

      // Buscar automáticamente la carpeta "Gestor" al conectar
      setIsLoadingDrive(true);
      const foundGestors = await findGestorFolders(authResult.accessToken);
      setGestorFolders(foundGestors);

      if (foundGestors.length > 0) {
        const primaryGestor = foundGestors[0];
        await loadDriveDirectory(authResult.accessToken, [
          { id: 'root', name: 'Mi Unidad' },
          primaryGestor,
        ]);
        toast.success(`Conectado a Drive · Carpeta "${primaryGestor.name}" abierta.`);
      } else {
        await loadDriveDirectory(authResult.accessToken, [{ id: 'root', name: 'Mi Unidad' }]);
        toast.info('Conectado a Drive. No se encontró una carpeta llamada "Gestor", mostrando Mi Unidad.');
      }
    } catch (err: any) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setDriveToken(null);
      }
      setDriveError(err?.message || 'No se pudo conectar con Google Drive.');
    } finally {
      setIsConnectingDrive(false);
      setIsLoadingDrive(false);
    }
  };

  const handleSwitchToDriveMode = () => {
    setInputMode('drive');
    const existingToken = getDriveAccessToken();
    if (existingToken && existingToken !== driveToken) {
      setDriveToken(existingToken);
    }
    if (existingToken && driveItems.length === 0 && !isLoadingDrive) {
      void (async () => {
        setIsLoadingDrive(true);
        try {
          const foundGestors = await findGestorFolders(existingToken);
          setGestorFolders(foundGestors);
          if (foundGestors.length > 0) {
            await loadDriveDirectory(existingToken, [
              { id: 'root', name: 'Mi Unidad' },
              foundGestors[0],
            ]);
          } else {
            await loadDriveDirectory(existingToken, [{ id: 'root', name: 'Mi Unidad' }]);
          }
        } catch (err: any) {
          if (err instanceof DriveAuthExpiredError) {
            clearDriveAccessToken();
            setDriveToken(null);
            setDriveError(err.message);
          } else {
            setDriveError(err?.message || 'No se pudo consultar Google Drive.');
          }
        } finally {
          setIsLoadingDrive(false);
        }
      })();
    }
  };

  const handleOpenDriveFolder = (folder: DriveCatalogItem) => {
    if (!driveToken) return;
    setDriveSearch('');
    const nextCrumbs = [...driveBreadcrumbs, { id: folder.targetId, name: folder.name }];
    void loadDriveDirectory(driveToken, nextCrumbs, '');
  };

  const handleJumpToGestor = async () => {
    if (!driveToken) return;
    setDriveSearch('');
    setIsLoadingDrive(true);
    try {
      const found = gestorFolders.length > 0 ? gestorFolders : await findGestorFolders(driveToken);
      setGestorFolders(found);
      if (found.length > 0) {
        await loadDriveDirectory(driveToken, [{ id: 'root', name: 'Mi Unidad' }, found[0]], '');
      } else {
        toast.info('No se encontró la carpeta "Gestor". Mostrando Mi Unidad.');
        await loadDriveDirectory(driveToken, [{ id: 'root', name: 'Mi Unidad' }], '');
      }
    } catch (err: any) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setDriveToken(null);
        setDriveError(err.message);
      } else {
        setDriveError(err?.message || 'Error buscando la carpeta Gestor.');
      }
    } finally {
      setIsLoadingDrive(false);
    }
  };

  const handleImportDriveItem = async (item: DriveCatalogItem) => {
    if (!driveToken) return;
    setDownloadingDriveId(item.id);
    setParsingStatus(`Descargando "${item.name}" de Google Drive...`);
    try {
      const downloadedFile = await downloadDriveItemAsFile(driveToken, item);
      await processImportedFile(downloadedFile);
    } catch (err: any) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setDriveToken(null);
        setDriveError(err.message);
        toast.error('Tu sesión de Google Drive expiró. Conecta nuevamente.');
      } else {
        toast.error(err?.message || `No se pudo importar "${item.name}" desde Drive.`);
      }
    } finally {
      setDownloadingDriveId(null);
      setParsingStatus('');
    }
  };

  const handleSelectSheet = (sheetName: string) => {
    const found = sheets.find((s) => s.sheetName === sheetName);
    if (!found) return;
    setActiveSheetName(found.sheetName);
    setDetectedColumns(found.columns);
    setRawRows(found.rows);
    setColumnMapping(found.suggestedMapping);
    applyTabularSheet(found.rows, found.suggestedMapping, detectedFormat);
  };

  const handleChangeMapping = (field: CatalogColumnField, colName: string) => {
    const nextMapping: CatalogColumnMapping = { ...columnMapping };
    if (!colName) {
      delete nextMapping[field];
    } else {
      nextMapping[field] = colName;
    }
    setColumnMapping(nextMapping);
    applyTabularSheet(rawRows, nextMapping, detectedFormat);
  };

  const handleParseWhatsAppLocal = () => {
    if (!rawText.trim()) {
      toast.error('Pega una lista de productos o un fragmento de chat de WhatsApp.');
      return;
    }
    const parsed = parseWhatsAppCatalogText(
      rawText,
      selectedCurrency,
      existingProductNames,
      defaultProtectedMargin
    );
    if (parsed.length === 0) {
      toast.error('No se detectaron líneas con formato Producto + Precio. Puedes probar "Ordenar con IA" o revisar los precios.');
      return;
    }
    setDetectedFormat('whatsapp');
    setDetectedColumns([]);
    setRawRows([]);
    setSheets([]);
    setMediaStats(null);
    setDrafts(parsed);
    setStep('preview');
    toast.success(`${parsed.length} productos detectados localmente. Verifica y ajusta si hace falta.`);
  };

  const handleParseWithAi = async (overrideText?: string) => {
    const textToParse = (overrideText ?? rawText).trim();
    if (!canUseAi) {
      toast.info('Ordenar textos desordenados con IA está incluido en Plan Pro + IA, Plan Fundador y Plan Diáspora. Usa "Detectar Lista (Gratis)" o actualiza tu plan.');
      return;
    }
    if (!textToParse) {
      toast.error('Pega el texto de WhatsApp o lista desordenada antes de analizar con IA.');
      return;
    }
    setIsAiParsing(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/gemini/parse-catalog-text', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          storeId,
          rawText: textToParse.slice(0, 18000),
          defaultCurrency: selectedCurrency,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'No se pudo interpretar el texto con IA');
      }
      const items = Array.isArray(data?.items) ? data.items : [];
      if (items.length === 0) {
        toast.error('La IA no encontró productos claros en el texto.');
        return;
      }

      // Conservar fotos extraídas del .zip si algún draft anterior tenía foto cuyo nombre coincida
      const prevWithImages = drafts.filter((d) => Boolean(d.image));
      const mapped: ImportedProductDraft[] = items.map((item: any, idx: number) => {
        const cleanName = String(item?.name || '').trim();
        const desc = String(item?.description || '').trim();
        const price = Math.max(0, roundToCurrency(Number(item?.price) || 0));
        const cost = Math.max(0, roundToCurrency(Number(item?.cost) || 0));
        const stock = Math.max(0, Math.round(Number(item?.stock) || 10));
        const currency = normalizeCurrency(item?.currency, selectedCurrency);
        const officialById = PLATFORM_CATEGORIES.find((c) => c.id === String(item?.masterCategoryId || '').trim());
        const matchedCat = officialById || matchPlatformCategory(cleanName, `${item?.category || ''} ${desc}`);
        const commRate = Number(item?.affiliateCommissionRate) || 0;
        const commType: 'percentage' | 'fixed' = item?.affiliateCommissionType === 'percentage' ? 'percentage' : 'fixed';
        const matchingImgDraft = prevWithImages.find((p) =>
          p.name.toLowerCase().includes(cleanName.toLowerCase().slice(0, 12)) ||
          cleanName.toLowerCase().includes(p.name.toLowerCase().slice(0, 12))
        );
        return {
          tempId: `ai-${Date.now()}-${idx}`,
          selected: Boolean(cleanName && price > 0),
          name: cleanName || `Producto #${idx + 1}`,
          price,
          cost,
          currency,
          stock,
          category: matchedCat?.name || String(item?.category || '').trim() || 'Víveres y Granos',
          masterCategoryId: matchedCat?.id || 'plat-cat-viveres',
          description: desc,
          sku: '',
          weightContent: String(item?.weightContent || '').trim(),
          image: matchingImgDraft?.image || '',
          ...(commRate > 0 ? { affiliateCommissionType: commType, affiliateCommissionRate: commRate } : {}),
          sourceFormat: 'ai',
          warnings: [],
        };
      });

      setDrafts(applyValidation(mapped));
      setStep('preview');
      toast.success(`La IA estructuró ${mapped.length} productos con éxito.`);
    } catch (err: any) {
      console.error('Error parseando catálogo con IA:', err);
      toast.error(err?.message || 'Error al analizar con IA. Puedes usar el detector local gratuito.');
    } finally {
      setIsAiParsing(false);
    }
  };

  const updateDraftField = (tempId: string, patch: Partial<ImportedProductDraft>) => {
    setDrafts((prev) => {
      const next = prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d));
      return applyValidation(next);
    });
  };

  const removeDraftRow = (tempId: string) => {
    setDrafts((prev) => applyValidation(prev.filter((d) => d.tempId !== tempId)));
  };

  const handleEstimateMissingCosts = () => {
    const marginFactor = Math.max(0.5, 1 - Math.min(45, defaultProtectedMargin) / 100);
    let updatedCount = 0;
    setDrafts((prev) => {
      const next = prev.map((d) => {
        if (d.cost <= 0 && d.price > 0) {
          updatedCount += 1;
          return { ...d, cost: roundToCurrency(d.price * marginFactor) };
        }
        return d;
      });
      return applyValidation(next);
    });
    if (updatedCount > 0) {
      toast.success(`Costo referencial calculado en ${updatedCount} productos usando ${defaultProtectedMargin}% de margen.`);
    } else {
      toast.info('Todos los productos con precio ya tienen costo asignado.');
    }
  };

  const toggleAllSelected = (checked: boolean) => {
    setDrafts((prev) =>
      prev.map((d) => ({
        ...d,
        selected: checked ? Boolean(d.name.trim() && d.price > 0) : false,
      }))
    );
  };

  const selectedValidDrafts = drafts.filter((d) => d.selected && d.name.trim() && d.price > 0);
  const floorViolations = selectedValidDrafts.filter((d) => {
    if (d.cost <= 0) return false;
    const floor = calculateProtectedFloorPrice(d.cost, defaultProtectedMargin);
    return d.price < floor;
  });

  const handleConfirmImport = async () => {
    if (!storeId) {
      toast.error('Selecciona una tienda activa antes de importar.');
      return;
    }
    if (selectedValidDrafts.length === 0) {
      toast.error('Marca al menos un producto válido con nombre y precio mayor a 0.');
      return;
    }
    if (floorViolations.length > 0) {
      toast.error(
        `Hay ${floorViolations.length} producto(s) cuyo precio está por debajo del piso protegido (${defaultProtectedMargin}%). Ajusta su precio o costo antes de guardar.`
      );
      return;
    }

    setIsSaving(true);
    setImportProgress({
      current: 0,
      total: selectedValidDrafts.length,
      percent: 4,
      message: `Preparando ${selectedValidDrafts.length} producto${selectedValidDrafts.length === 1 ? '' : 's'}...`,
    });
    try {
      const now = Date.now();
      const productsToSave: Product[] = selectedValidDrafts.map((d, idx) => {
        const finalId = `prod-${storeId}-${now}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
        const costNum = Math.max(0, roundToCurrency(Number(d.cost) || 0));
        const priceNum = Math.max(0.01, roundToCurrency(Number(d.price) || 0));
        const catObj = PLATFORM_CATEGORIES.find((c) => c.id === d.masterCategoryId || c.name === d.category);
        return {
          id: finalId,
          storeId,
          name: d.name.trim(),
          description: d.description.trim() || (d.weightContent ? `Presentación: ${d.weightContent}` : ''),
          price: priceNum,
          ceilingPrice: priceNum,
          cost: costNum,
          baseCost: costNum,
          protectedMargin: defaultProtectedMargin,
          minProfitMargin: defaultProtectedMargin,
          targetProfitMargin: Math.min(50, Math.max(defaultProtectedMargin, 25)),
          customMarginEnabled: true,
          currency: d.currency,
          category: d.category.trim() || catObj?.name || 'Víveres y Granos',
          masterCategoryId: d.masterCategoryId || catObj?.id || 'plat-cat-viveres',
          stock: Math.max(0, Math.round(Number(d.stock) || 0)),
          image: d.image || '',
          imageUrl: d.image || '',
          images: d.image ? [d.image] : [],
          sku: d.sku.trim(),
          weightContent: d.weightContent.trim(),
          packagingOptions: [],
          wholesaleTiers: [],
          stockType: 'own',
          ...(d.affiliateCommissionRate && d.affiliateCommissionRate > 0
            ? {
                affiliateCommissionType: d.affiliateCommissionType || 'fixed',
                affiliateCommissionRate: d.affiliateCommissionRate,
              }
            : {}),
          active: true,
          createdAt: now + idx,
          updatedAt: now + idx,
        };
      });

      await onImportProducts(productsToSave, (progress) => {
        setImportProgress(progress);
      });
      setImportProgress({
        current: productsToSave.length,
        total: productsToSave.length,
        percent: 100,
        message: `¡${productsToSave.length} producto${productsToSave.length === 1 ? '' : 's'} importados con éxito!`,
      });
      toast.success(`¡${productsToSave.length} productos importados al catálogo!`);
      resetModalState();
      onClose();
    } catch (err: any) {
      console.error('Error importando productos en lote:', err);
      toast.error(err?.message || 'Ocurrió un error guardando los productos importados.');
    } finally {
      setIsSaving(false);
      setImportProgress(null);
    }
  };

  const parsingPercentMatch = parsingStatus.match(/(\d+)\s+de\s+(\d+)/i);
  const computedParsingPercent = parsingPercentMatch
    ? Math.min(95, Math.max(8, Math.round((Number(parsingPercentMatch[1]) / Math.max(1, Number(parsingPercentMatch[2]))) * 95)))
    : null;

  return (
    <Dialog open={isOpen} onOpenChange={(open: boolean) => { if (!open && !isSaving) handleClose(); }}>
      <DialogContent className="w-[96vw] sm:max-w-5xl max-h-[92dvh] flex flex-col p-0 rounded-3xl border border-border bg-card shadow-2xl overflow-hidden">
        <DialogHeader className="p-3.5 sm:p-5 border-b border-border bg-muted/30 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-7 sm:pr-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl sm:rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Upload className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-sm sm:text-xl font-black text-foreground truncate">
                  Importar Catálogo Universal
                </DialogTitle>
                <DialogDescription className={`text-[11px] sm:text-xs text-muted-foreground mt-0.5 ${step === 'preview' ? 'hidden sm:block' : ''}`}>
                  Importa exportaciones de WhatsApp (.zip con fotos o .txt), Excel (.xlsx/.xls), CSV o JSON de cualquier estructura.
                </DialogDescription>
              </div>
            </div>
            <Badge variant="outline" className="text-[10px] font-bold shrink-0">
              {step === 'input' ? 'Paso 1: Origen' : `Paso 2: Revisar (${drafts.length})`}
            </Badge>
          </div>
        </DialogHeader>

        {/* Barra de progreso persistente para lectura, IA o guardado masivo */}
        {(isSaving || isParsing || isAiParsing) && (
          <div
            role="status"
            aria-live="polite"
            className="px-4 sm:px-6 py-3 border-b border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/15 shrink-0 space-y-2"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-spin shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-foreground truncate">
                    {isSaving
                      ? (importProgress?.message || 'Importando productos...')
                      : isAiParsing
                        ? 'Analizando y ordenando tu lista con IA...'
                        : (parsingStatus || 'Procesando archivo de catálogo...')}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    No cierres esta ventana mientras termina el proceso.
                  </p>
                </div>
              </div>
              <span className="text-xs font-black tabular-nums text-amber-700 dark:text-amber-300 shrink-0">
                {isSaving && importProgress
                  ? `${importProgress.percent}%`
                  : computedParsingPercent !== null
                    ? `${computedParsingPercent}%`
                    : '...'}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-amber-950/10 dark:bg-slate-800 overflow-hidden">
              {isSaving && importProgress ? (
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-emerald-500 to-emerald-600 transition-all duration-300 ease-out"
                  style={{ width: `${Math.max(4, Math.min(100, importProgress.percent))}%` }}
                />
              ) : computedParsingPercent !== null ? (
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-primary transition-all duration-300 ease-out"
                  style={{ width: `${computedParsingPercent}%` }}
                />
              ) : (
                <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-emerald-500 animate-pulse" />
              )}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {step === 'input' ? (
            <>
              {/* Selector de Formato / Origen (4 opciones generales) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => setInputMode('whatsapp_export')}
                  className={`p-3.5 rounded-2xl border-2 text-left transition-all flex items-start gap-2.5 ${
                    inputMode === 'whatsapp_export'
                      ? 'border-emerald-600 bg-emerald-500/10'
                      : 'border-border bg-background hover:border-emerald-500/40'
                  }`}
                >
                  <FileArchive className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-black text-xs text-foreground">
                      Exportación WhatsApp
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Lee y transforma archivos <strong>.zip (con fotos)</strong> o <strong>.txt</strong> exportados de chats.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setInputMode('file')}
                  className={`p-3.5 rounded-2xl border-2 text-left transition-all flex items-start gap-2.5 ${
                    inputMode === 'file'
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-background hover:border-primary/40'
                  }`}
                >
                  <FileSpreadsheet className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="font-black text-xs text-foreground">
                      Excel / CSV / JSON
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Adapta <strong>.xlsx, .xls, .ods, .csv</strong> o <strong>.json</strong> de cualquier estructura.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleSwitchToDriveMode}
                  className={`p-3.5 rounded-2xl border-2 text-left transition-all flex items-start gap-2.5 ${
                    inputMode === 'drive'
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-border bg-background hover:border-blue-500/40'
                  }`}
                >
                  <HardDrive className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-black text-xs text-foreground">
                      Google Drive (Nube)
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Importa desde cualquier carpeta de tu nube archivos <strong>.zip de WhatsApp</strong>, Excel o Sheets.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setInputMode('whatsapp')}
                  className={`p-3.5 rounded-2xl border-2 text-left transition-all flex items-start gap-2.5 ${
                    inputMode === 'whatsapp'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-border bg-background hover:border-amber-500/40'
                  }`}
                >
                  <MessageSquareText className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-black text-xs text-foreground">
                      Pegar Chat o Lista
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Pega mensajes sueltos de WhatsApp con o sin ayuda de IA.
                    </p>
                  </div>
                </button>
              </div>

              {/* Moneda por defecto */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-muted/40 border border-border">
                <div>
                  <span className="text-xs font-black text-foreground block">Moneda por defecto si no se especifica</span>
                  <span className="text-[11px] text-muted-foreground">Si un producto o columna indica USD, MLC o CUP explícitamente, se respeta automáticamente.</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['CUP', 'MLC', 'USD'] as Currency[]).map((cur) => (
                    <Button
                      key={cur}
                      type="button"
                      size="sm"
                      variant={selectedCurrency === cur ? 'default' : 'outline'}
                      onClick={() => setSelectedCurrency(cur)}
                      className="h-8 rounded-xl text-xs font-black px-3"
                    >
                      {cur}
                    </Button>
                  ))}
                </div>
              </div>

              {inputMode === 'whatsapp_export' ? (
                <div className="space-y-4">
                  <input
                    ref={whatsappZipInputRef}
                    type="file"
                    accept=".zip,.txt"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <div
                    onClick={() => !isParsing && whatsappZipInputRef.current?.click()}
                    className="border-2 border-dashed border-emerald-500/40 hover:border-emerald-500 rounded-3xl p-7 sm:p-8 text-center cursor-pointer transition-all bg-emerald-500/5 hover:bg-emerald-500/10 space-y-3"
                  >
                    {isParsing ? (
                      <Loader2 className="w-10 h-10 mx-auto text-emerald-600 animate-spin" />
                    ) : (
                      <div className="flex items-center justify-center gap-3">
                        <FileArchive className="w-10 h-10 text-emerald-600" />
                        <ImageIcon className="w-8 h-8 text-emerald-500" />
                      </div>
                    )}
                    <div>
                      <p className="font-black text-sm text-foreground">
                        {isParsing
                          ? parsingStatus || 'Descomprimiendo y transformando exportación de WhatsApp...'
                          : 'Seleccionar exportación de WhatsApp (.zip con multimedia o .txt)'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1.5 max-w-xl mx-auto">
                        Funciona con exportaciones estándar de <strong>WhatsApp Android, iPhone y WhatsApp Web</strong> (<code>_chat.txt</code>, <code>Chat de WhatsApp...txt</code> y <code>.zip</code> con fotos adjuntas). Extrae nombres, precios, stock, categorías y vincula cada foto automáticamente, permitiéndote importarlo o <strong>transformarlo a Excel/CSV</strong>.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="p-3 rounded-2xl bg-muted/30 border border-border">
                      <p className="font-black text-foreground">1. Exporta desde WhatsApp</p>
                      <p className="text-muted-foreground mt-0.5">En tu grupo o chat de catálogo: Más → Exportar chat → <strong>Incluir archivos</strong> (genera un <code>.zip</code>).</p>
                    </div>
                    <div className="p-3 rounded-2xl bg-muted/30 border border-border">
                      <p className="font-black text-foreground">2. Lectura y Vínculo Auto</p>
                      <p className="text-muted-foreground mt-0.5">Emparejamos cada foto adjunta con su descripción y precio, limpiando fechas y remitentes.</p>
                    </div>
                    <div className="p-3 rounded-2xl bg-muted/30 border border-border">
                      <p className="font-black text-foreground">3. Importa o Transforma</p>
                      <p className="text-muted-foreground mt-0.5">Cárgalo directo a tu tienda o descárgalo transformado a <strong>Excel (.xlsx) / CSV</strong>.</p>
                    </div>
                  </div>
                </div>
              ) : inputMode === 'drive' ? (
                <div className="space-y-4">
                  {!driveToken ? (
                    <div className="rounded-3xl border border-border bg-muted/20 p-6 sm:p-8 text-center space-y-4">
                      <div className="mx-auto h-12 w-12 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                        <FolderOpen className="w-6 h-6" />
                      </div>
                      <div className="space-y-1.5 max-w-lg mx-auto">
                        <h3 className="font-black text-sm sm:text-base text-foreground">
                          Conecta Google Drive como origen en la nube
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Concede permiso de solo lectura para navegar tus carpetas en la nube e importar exportaciones <strong>.zip de WhatsApp</strong> (incluyendo fotos multimedia), hojas Excel, CSV o Google Sheets.
                        </p>
                      </div>

                      {driveError && (
                        <div className="max-w-md mx-auto p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          {driveError}
                        </div>
                      )}

                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          disabled={isConnectingDrive}
                          onClick={handleConnectGoogleDrive}
                          className="inline-flex items-center gap-3 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-all disabled:opacity-60"
                        >
                          {isConnectingDrive ? (
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                          ) : (
                            <svg
                              version="1.1"
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 48 48"
                              className="w-5 h-5 shrink-0"
                            >
                              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                              <path fill="none" d="M0 0h48v48H0z" />
                            </svg>
                          )}
                          <span>
                            {isConnectingDrive ? 'Conectando con Google Drive...' : 'Conectar con Google Drive'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Barra superior de Drive */}
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl border border-border bg-muted/30">
                        <div className="flex flex-wrap items-center gap-1 text-xs font-bold min-w-0">
                          {driveBreadcrumbs.map((crumb, idx) => (
                            <React.Fragment key={`${crumb.id}-${idx}`}>
                              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                              <button
                                type="button"
                                onClick={() =>
                                  void loadDriveDirectory(driveToken, driveBreadcrumbs.slice(0, idx + 1), '')
                                }
                                className={`px-2 py-1 rounded-lg transition-colors truncate max-w-[160px] ${
                                  idx === driveBreadcrumbs.length - 1
                                    ? 'bg-primary/15 text-primary font-black'
                                    : 'text-muted-foreground hover:bg-muted'
                                }`}
                              >
                                {crumb.name}
                              </button>
                            </React.Fragment>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {driveAccountLabel && (
                            <span className="text-[11px] font-semibold text-muted-foreground hidden sm:inline mr-1">
                              {driveAccountLabel}
                            </span>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void loadDriveDirectory(driveToken, [{ id: 'root', name: 'Mi Unidad' }], '')}
                            disabled={isLoadingDrive}
                            className="h-8 rounded-xl text-[11px] font-bold gap-1"
                          >
                            <HardDrive className="w-3.5 h-3.5 text-blue-600" />
                            <span>Mi Unidad</span>
                          </Button>
                          {gestorFolders.length > 0 && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handleJumpToGestor}
                              disabled={isLoadingDrive}
                              className="h-8 rounded-xl text-[11px] font-bold gap-1"
                            >
                              <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                              <span>{gestorFolders[0].name}</span>
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void loadDriveDirectory(driveToken, driveBreadcrumbs, driveSearch)}
                            disabled={isLoadingDrive}
                            className="h-8 rounded-xl text-[11px] font-bold gap-1"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`} />
                            <span className="hidden sm:inline">Actualizar</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleConnectGoogleDrive}
                            disabled={isConnectingDrive}
                            className="h-8 rounded-xl text-[11px] font-bold"
                          >
                            Cambiar cuenta
                          </Button>
                        </div>
                      </div>

                      {/* Buscador dentro de Drive */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadDriveDirectory(driveToken, driveBreadcrumbs, driveSearch);
                        }}
                        className="flex items-center gap-2"
                      >
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                          <Input
                            value={driveSearch}
                            onChange={(e) => setDriveSearch(e.target.value)}
                            placeholder="Buscar archivo .zip, Excel o catálogo en esta carpeta..."
                            className="h-9 pl-8 rounded-xl text-xs"
                          />
                        </div>
                        <Button type="submit" size="sm" variant="outline" disabled={isLoadingDrive} className="h-9 rounded-xl text-xs font-bold">
                          Buscar
                        </Button>
                        {driveSearch && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setDriveSearch('');
                              void loadDriveDirectory(driveToken, driveBreadcrumbs, '');
                            }}
                            className="h-9 rounded-xl text-xs"
                          >
                            Limpiar
                          </Button>
                        )}
                      </form>

                      {driveError && (
                        <div className="p-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                          <span className="font-semibold">{driveError}</span>
                          <Button type="button" size="sm" variant="outline" onClick={handleConnectGoogleDrive} className="h-7 rounded-lg text-[11px] font-bold">
                            Reconectar Google
                          </Button>
                        </div>
                      )}

                      {parsingStatus && (
                        <div className="p-3 rounded-2xl border border-primary/30 bg-primary/10 flex items-center gap-2 text-xs font-bold text-primary">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span>{parsingStatus}</span>
                        </div>
                      )}

                      {/* Listado real de carpetas y archivos de Drive */}
                      <div className="border border-border rounded-2xl divide-y divide-border max-h-72 overflow-y-auto bg-background">
                        {isLoadingDrive ? (
                          <div className="p-6 space-y-2.5">
                            {[0, 1, 2].map((skeletonIdx) => (
                              <div key={skeletonIdx} className="h-11 rounded-xl bg-muted/60 animate-pulse" />
                            ))}
                          </div>
                        ) : driveItems.length === 0 ? (
                          <div className="p-8 text-center space-y-2">
                            <FolderOpen className="w-8 h-8 mx-auto text-muted-foreground/60" />
                            <p className="text-xs font-bold text-foreground">
                              No se encontraron archivos compatibles en esta carpeta
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Soporta exportaciones .zip de WhatsApp, Excel (.xlsx/.xls), Google Sheets, CSV y TXT/JSON.
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void loadDriveDirectory(driveToken, [{ id: 'all', name: 'Todo mi Drive' }], driveSearch)}
                              className="h-8 rounded-xl text-xs font-bold mt-2"
                            >
                              Buscar en todo mi Drive
                            </Button>
                          </div>
                        ) : (
                          driveItems.map((item) => (
                            <div
                              key={item.id}
                              className="p-3 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                {item.isFolder ? (
                                  <FolderOpen className="w-5 h-5 text-amber-500 shrink-0" />
                                ) : item.formatLabel.includes('.zip') ? (
                                  <FileArchive className="w-5 h-5 text-emerald-600 shrink-0" />
                                ) : item.formatLabel.includes('Excel') || item.formatLabel.includes('Sheet') ? (
                                  <FileSpreadsheet className="w-5 h-5 text-primary shrink-0" />
                                ) : (
                                  <FileText className="w-5 h-5 text-blue-500 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-foreground truncate">
                                    {item.name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                                    <span className="font-bold text-foreground/80">{item.formatLabel}</span>
                                    {item.sizeBytes ? <span>• {formatDriveBytes(item.sizeBytes)}</span> : null}
                                    {item.modifiedTime ? (
                                      <span>• {new Date(item.modifiedTime).toLocaleDateString()}</span>
                                    ) : null}
                                  </div>
                                </div>
                              </div>

                              {item.isFolder ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenDriveFolder(item)}
                                  className="h-8 rounded-xl text-xs font-bold shrink-0"
                                >
                                  Abrir
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={Boolean(downloadingDriveId) || isParsing}
                                  onClick={() => void handleImportDriveItem(item)}
                                  className="h-8 rounded-xl text-xs font-black gap-1.5 shrink-0"
                                >
                                  {downloadingDriveId === item.id ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      <span>Leyendo...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Download className="w-3.5 h-3.5" />
                                      <span>Importar</span>
                                    </>
                                  )}
                                </Button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : inputMode === 'whatsapp' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                      Pega aquí tu lista de productos o chat exportado de WhatsApp
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setRawText(WHATSAPP_SAMPLE_TEXT)}
                      className="h-7 text-[11px] font-bold text-primary"
                    >
                      Probar con ejemplo de WhatsApp
                    </Button>
                  </div>
                  <Textarea
                    rows={8}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder={`Ejemplo:\n🍗 Pollo 10 lb - $3,400 CUP stock 20\n🫒 Aceite 1L - 950 CUP\n🧼 Jabón Pack x4 - 4.50 USD`}
                    className="rounded-2xl font-mono text-xs bg-background border-border p-4"
                  />
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleParseWhatsAppLocal}
                      className="rounded-xl h-10 font-black text-xs gap-2"
                    >
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>Detectar Lista (Gratis · Sin Datos)</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={isAiParsing}
                      onClick={() => handleParseWithAi()}
                      className={`rounded-xl h-10 font-black text-xs gap-2 ${
                        canUseAi
                          ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                          : 'bg-muted text-muted-foreground hover:bg-muted/80'
                      }`}
                    >
                      {isAiParsing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Ordenando con IA...</span>
                        </>
                      ) : (
                        <>
                          {canUseAi ? <Sparkles className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                          <span>Ordenar Texto Enredado con IA</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.ods,.csv,.tsv,.json,.zip,.txt"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <div
                    onClick={() => !isParsing && fileInputRef.current?.click()}
                    className="border-2 border-dashed border-border hover:border-primary/60 rounded-3xl p-7 sm:p-8 text-center cursor-pointer transition-all bg-muted/20 hover:bg-primary/5 space-y-3"
                  >
                    {isParsing ? (
                      <Loader2 className="w-10 h-10 mx-auto text-primary animate-spin" />
                    ) : (
                      <div className="flex items-center justify-center gap-3">
                        <FileSpreadsheet className="w-9 h-9 text-primary" />
                      </div>
                    )}
                    <div>
                      <p className="font-black text-sm text-foreground">
                        {isParsing ? (parsingStatus || 'Procesando archivo...') : 'Haz clic para seleccionar tu Excel, CSV o JSON'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1 max-w-xl mx-auto">
                        Compatible con <strong>Excel (.xlsx, .xls, .ods)</strong>, <strong>.csv</strong>, <strong>.tsv</strong> y <strong>.json</strong> de cualquier formato o columnas (también lee <code>.zip</code> / <code>.txt</code>).
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-muted/30 border border-border">
                    <span className="text-xs font-bold text-muted-foreground">
                      ¿Prefieres llenar una hoja ordenada desde cero?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={downloadExcelCatalogTemplate}
                        className="rounded-xl h-8 text-xs font-bold gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Plantilla Excel (.xlsx)</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={downloadCsvCatalogTemplate}
                        className="rounded-xl h-8 text-xs font-bold gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5 text-primary" />
                        <span>Plantilla CSV (.csv)</span>
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3 sm:space-y-4">
              {/* Barra de acciones en vista previa */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-3 rounded-2xl bg-muted/40 border border-border">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStep('input')}
                    className="h-8 rounded-xl text-[11px] font-bold gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Cambiar archivo</span>
                  </Button>
                  <Badge className="bg-emerald-600 text-white text-[10px] sm:text-[11px] font-black">
                    {selectedValidDrafts.length} listos
                  </Badge>
                  {mediaStats && mediaStats.zipImagesFound > 0 ? (
                    <Badge variant="outline" className="text-[10px] sm:text-[11px] font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 gap-1">
                      <ImageIcon className="w-3 h-3" />
                      {mediaStats.zipImagesAttached}/{mediaStats.zipImagesFound} fotos
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] sm:text-[11px] font-bold border-border text-muted-foreground gap-1">
                      <ImageIcon className="w-3 h-3" />
                      {drafts.filter((d) => Boolean(d.image) && !failedPreviewImages.has(d.tempId)).length}/{drafts.length} con foto
                    </Badge>
                  )}
                  {floorViolations.length > 0 && (
                    <Badge className="bg-rose-600 text-white text-[10px] sm:text-[11px] font-black">
                      {floorViolations.length} bajo margen ({defaultProtectedMargin}%)
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {rawRows.length > 0 && detectedColumns.length > 0 && (
                    <Button
                      type="button"
                      variant={showColumnMapper ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setShowColumnMapper((v) => !v)}
                      className="h-8 rounded-xl text-[11px] font-bold gap-1.5"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Ajustar Columnas ({detectedColumns.length})</span>
                    </Button>
                  )}
                  {rawChatTextForAi && canUseAi && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isAiParsing}
                      onClick={() => handleParseWithAi(rawChatTextForAi)}
                      className="h-8 rounded-xl text-[11px] font-bold gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-300"
                    >
                      {isAiParsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>Refinar con IA</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const list = selectedValidDrafts.length > 0 ? selectedValidDrafts : drafts;
                      if (list.length === 0) return;
                      exportDraftsToExcel(list, `Catalogo_${storeId || 'PaTi'}`);
                      toast.success(`Catálogo transformado y descargado en Excel (${list.length} filas).`);
                    }}
                    className="h-8 rounded-xl text-[11px] font-bold gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                    title="Transformar y descargar este catálogo como hoja Excel (.xlsx)"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>A Excel (.xlsx)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const list = selectedValidDrafts.length > 0 ? selectedValidDrafts : drafts;
                      if (list.length === 0) return;
                      exportDraftsToCsv(list, `Catalogo_${storeId || 'PaTi'}`);
                      toast.success(`Catálogo transformado y descargado en CSV (${list.length} filas).`);
                    }}
                    className="h-8 rounded-xl text-[11px] font-bold gap-1.5"
                    title="Transformar y descargar este catálogo como archivo CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>A CSV</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleEstimateMissingCosts}
                    className="h-8 rounded-xl text-[11px] font-bold gap-1.5"
                    title="Calcula automáticamente el costo en productos que tienen costo en 0"
                  >
                    <Calculator className="w-3.5 h-3.5 text-amber-500" />
                    <span>Estimar Costos Faltantes</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => toggleAllSelected(selectedValidDrafts.length < drafts.length)}
                    className="h-8 rounded-xl text-[11px] font-bold"
                  >
                    {selectedValidDrafts.length < drafts.length ? 'Marcar todos' : 'Desmarcar todos'}
                  </Button>
                </div>
              </div>

              {/* Adaptador interactivo de columnas y hojas para cualquier Excel / CSV / JSON */}
              {showColumnMapper && rawRows.length > 0 && detectedColumns.length > 0 && (
                <div className="p-4 rounded-2xl border border-primary/30 bg-primary/5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-black text-foreground">
                        Adaptar Estructura del Archivo ({rawRows.length} filas leídas)
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Si tu archivo usa nombres de columnas distintos, elige qué columna corresponde a cada campo y la tabla se actualizará al instante.
                      </p>
                    </div>
                    {sheets.length > 1 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-muted-foreground">Hoja:</span>
                        <select
                          value={activeSheetName}
                          onChange={(e) => handleSelectSheet(e.target.value)}
                          className="h-8 rounded-xl border border-input bg-background px-2.5 text-xs font-bold"
                        >
                          {sheets.map((s) => (
                            <option key={s.sheetName} value={s.sheetName}>
                              {s.sheetName} ({s.rows.length} filas)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    {COLUMN_FIELD_LABELS.map(({ key, label }) => (
                      <div key={key} className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground block truncate">
                          {label}
                        </label>
                        <select
                          value={columnMapping[key] || ''}
                          onChange={(e) => handleChangeMapping(key, e.target.value)}
                          className="w-full h-8 rounded-xl border border-input bg-background px-2 text-xs font-semibold"
                        >
                          <option value="">— Sin asignar —</option>
                          {detectedColumns.map((col) => (
                            <option key={col} value={col}>
                              {col}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Encabezado de columnas en escritorio */}
              {drafts.length > 0 && (
                <div className="hidden md:grid md:grid-cols-12 gap-2.5 px-3 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  <div className="md:col-span-4 pl-6">Foto y Producto</div>
                  <div className="md:col-span-2">Precio Venta</div>
                  <div className="md:col-span-2">Costo</div>
                  <div className="md:col-span-1">Moneda</div>
                  <div className="md:col-span-1">Stock</div>
                  <div className="md:col-span-2">Categoría</div>
                </div>
              )}

              {/* Tabla editable responsiva */}
              <div className="space-y-2">
                {drafts.slice(0, visiblePreviewCount).map((row) => {
                  const hasValidImage = Boolean(row.image) && !failedPreviewImages.has(row.tempId);
                  return (
                    <div
                      key={row.tempId}
                      className={`p-2.5 sm:p-3 rounded-2xl border transition-all ${
                        row.selected
                          ? 'border-border bg-background'
                          : 'border-border/50 bg-muted/20 opacity-65'
                      }`}
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-2.5 items-center">
                        <div className="md:col-span-4 flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => updateDraftField(row.tempId, { selected: e.target.checked })}
                            className="h-4 w-4 rounded border-border accent-emerald-600 shrink-0"
                          />
                          {hasValidImage ? (
                            <img
                              src={row.image}
                              alt={row.name}
                              onError={() =>
                                setFailedPreviewImages((prev) => {
                                  const next = new Set(prev);
                                  next.add(row.tempId);
                                  return next;
                                })
                              }
                              className="h-9 w-9 rounded-lg object-cover border border-border shrink-0 bg-muted"
                            />
                          ) : (
                            <div
                              title="Sin foto"
                              className="h-9 w-9 rounded-lg border border-dashed border-border bg-muted/50 text-muted-foreground/60 flex items-center justify-center shrink-0"
                            >
                              <ImageIcon className="w-4 h-4" />
                            </div>
                          )}
                          <Input
                            value={row.name}
                            onChange={(e) => updateDraftField(row.tempId, { name: e.target.value })}
                            placeholder="Nombre del producto"
                            className="h-8 text-xs font-bold rounded-xl min-w-0"
                          />
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => removeDraftRow(row.tempId)}
                            className="h-8 w-8 md:hidden text-rose-500 hover:text-rose-600 shrink-0"
                            title="Quitar fila"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 md:contents gap-2 pl-6 md:pl-0">
                          <div className="md:col-span-2">
                            <label className="text-[10px] font-bold text-muted-foreground md:hidden block mb-0.5">Precio Venta</label>
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              value={row.price}
                              onChange={(e) =>
                                updateDraftField(row.tempId, {
                                  price: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-8 text-xs font-black tabular-nums rounded-xl"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="text-[10px] font-bold text-muted-foreground md:hidden block mb-0.5">Costo</label>
                            <Input
                              type="number"
                              min={0}
                              step="0.01"
                              value={row.cost}
                              onChange={(e) =>
                                updateDraftField(row.tempId, {
                                  cost: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-8 text-xs font-bold tabular-nums rounded-xl"
                              placeholder="Costo"
                            />
                          </div>

                          <div className="md:col-span-1">
                            <label className="text-[10px] font-bold text-muted-foreground md:hidden block mb-0.5">Moneda</label>
                            <select
                              value={row.currency}
                              onChange={(e) =>
                                updateDraftField(row.tempId, { currency: e.target.value as Currency })
                              }
                              className="w-full h-8 rounded-xl border border-input bg-background px-2 text-xs font-bold"
                            >
                              <option value="CUP">CUP</option>
                              <option value="MLC">MLC</option>
                              <option value="USD">USD</option>
                            </select>
                          </div>

                          <div className="md:col-span-1">
                            <label className="text-[10px] font-bold text-muted-foreground md:hidden block mb-0.5">Stock</label>
                            <Input
                              type="number"
                              min={0}
                              value={row.stock}
                              onChange={(e) =>
                                updateDraftField(row.tempId, {
                                  stock: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                })
                              }
                              className="h-8 text-xs font-bold tabular-nums rounded-xl"
                            />
                          </div>
                        </div>

                        <div className="md:col-span-2 flex items-center gap-1.5 pl-6 md:pl-0">
                          <select
                            value={row.masterCategoryId}
                            onChange={(e) => {
                              const cat = PLATFORM_CATEGORIES.find((c) => c.id === e.target.value);
                              updateDraftField(row.tempId, {
                                masterCategoryId: e.target.value,
                                category: cat?.name || row.category,
                              });
                            }}
                            className="w-full h-8 rounded-xl border border-input bg-background px-2 text-[11px] font-semibold truncate"
                          >
                            {PLATFORM_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => removeDraftRow(row.tempId)}
                            className="hidden md:inline-flex h-8 w-8 text-rose-500 hover:text-rose-600 shrink-0"
                            title="Quitar fila"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Descripción y comisión detectada (editables antes de guardar) */}
                      <div className="mt-2 pl-6 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                        <Input
                          value={row.description}
                          onChange={(e) => updateDraftField(row.tempId, { description: e.target.value })}
                          placeholder="Descripción (opcional)"
                          className="h-7 text-[11px] rounded-xl bg-muted/30 min-w-0 flex-1"
                        />
                        {row.affiliateCommissionRate && row.affiliateCommissionRate > 0 ? (
                          <div className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[10px] font-black shrink-0 w-fit">
                            <span>
                              Comisión:{' '}
                              {row.affiliateCommissionType === 'percentage'
                                ? `${row.affiliateCommissionRate}%`
                                : `${row.affiliateCommissionRate.toLocaleString()} ${row.currency}`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraftField(row.tempId, {
                                  affiliateCommissionRate: undefined,
                                  affiliateCommissionType: undefined,
                                })
                              }
                              className="opacity-70 hover:opacity-100 leading-none px-0.5"
                              title="Quitar comisión detectada"
                            >
                              ×
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {row.warnings.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2 pl-6">
                          {row.warnings.map((w, i) => (
                            <Badge
                              key={i}
                              variant="outline"
                              className={`text-[10px] font-bold gap-1 ${
                                w.includes('piso') || w.includes('Precio en 0')
                                  ? 'border-rose-500/40 text-rose-600 bg-rose-500/10'
                                  : 'border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10'
                              }`}
                            >
                              <AlertTriangle className="w-2.5 h-2.5" />
                              {w}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {drafts.length > visiblePreviewCount && (
                  <div className="flex justify-center pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setVisiblePreviewCount((c) => c + 60)}
                      className="rounded-xl text-xs font-bold"
                    >
                      Mostrar más ({drafts.length - visiblePreviewCount} restantes de {drafts.length})
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 border-t border-border bg-muted/30 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-muted-foreground">
            {step === 'preview'
              ? 'Puedes editar nombres, precios, stock, descripción, comisiones o categorías antes de guardar.'
              : 'No se guarda ningún producto hasta que confirmes en la vista previa.'}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={handleClose} disabled={isSaving} className="rounded-xl h-10 text-xs font-bold">
              Cancelar
            </Button>
            {step === 'preview' && (
              <Button
                type="button"
                disabled={isSaving || selectedValidDrafts.length === 0 || floorViolations.length > 0}
                onClick={handleConfirmImport}
                className="rounded-xl h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-2 px-5"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {importProgress && importProgress.total > 0
                        ? `Importando ${importProgress.current}/${importProgress.total} (${importProgress.percent}%)...`
                        : 'Importando...'}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Importar {selectedValidDrafts.length} Productos</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
