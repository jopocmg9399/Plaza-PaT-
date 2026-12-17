const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Tu sesión de Google Drive expiró o requiere volver a autorizar permisos.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export interface DriveCatalogItem {
  id: string;
  targetId: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  modifiedTime?: string;
  isFolder: boolean;
  isSupportedCatalog: boolean;
  formatLabel: string;
  isGoogleWorkspaceDoc: boolean;
}

export interface DriveFolderRef {
  id: string;
  name: string;
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';
const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function classifyDriveFile(raw: any): DriveCatalogItem {
  const isShortcut = raw?.mimeType === SHORTCUT_MIME && raw?.shortcutDetails?.targetId;
  const effectiveId = isShortcut ? String(raw.shortcutDetails.targetId) : String(raw?.id || '');
  const effectiveMime = isShortcut
    ? String(raw.shortcutDetails.targetMimeType || raw.mimeType || '')
    : String(raw?.mimeType || '');
  const name = String(raw?.name || 'Sin nombre');
  const lower = name.toLowerCase();

  const isFolder = effectiveMime === FOLDER_MIME;
  let formatLabel = 'Archivo';
  let isSupportedCatalog = false;
  let isGoogleWorkspaceDoc = false;

  if (isFolder) {
    formatLabel = 'Carpeta';
  } else if (lower.endsWith('.zip') || effectiveMime.includes('zip')) {
    formatLabel = 'WhatsApp .zip';
    isSupportedCatalog = true;
  } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.ods') || effectiveMime.includes('spreadsheetml') || effectiveMime.includes('ms-excel')) {
    formatLabel = 'Excel';
    isSupportedCatalog = true;
  } else if (effectiveMime === GOOGLE_SHEET_MIME) {
    formatLabel = 'Google Sheet';
    isSupportedCatalog = true;
    isGoogleWorkspaceDoc = true;
  } else if (lower.endsWith('.csv')) {
    formatLabel = 'CSV';
    isSupportedCatalog = true;
  } else if (lower.endsWith('.tsv')) {
    formatLabel = 'TSV';
    isSupportedCatalog = true;
  } else if (lower.endsWith('.json') || effectiveMime === 'application/json') {
    formatLabel = 'JSON';
    isSupportedCatalog = true;
  } else if (lower.endsWith('.txt') || effectiveMime === 'text/plain') {
    formatLabel = 'Texto / Chat';
    isSupportedCatalog = true;
  } else if (effectiveMime === GOOGLE_DOC_MIME) {
    formatLabel = 'Google Doc';
    isSupportedCatalog = true;
    isGoogleWorkspaceDoc = true;
  }

  return {
    id: String(raw?.id || effectiveId),
    targetId: effectiveId,
    name,
    mimeType: effectiveMime,
    sizeBytes: raw?.size ? Number(raw.size) : undefined,
    modifiedTime: raw?.modifiedTime ? String(raw.modifiedTime) : undefined,
    isFolder,
    isSupportedCatalog,
    formatLabel,
    isGoogleWorkspaceDoc,
  };
}

async function driveFetchJson(url: string, accessToken: string): Promise<any> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const apiMsg = data?.error?.message || `Error ${res.status} al consultar Google Drive.`;
    if (res.status === 403 && /insufficient|scope|token|auth/i.test(apiMsg)) {
      throw new DriveAuthExpiredError(apiMsg);
    }
    throw new Error(apiMsg);
  }

  return data;
}

const FILE_FIELDS = 'files(id,name,mimeType,size,modifiedTime,shortcutDetails(targetId,targetMimeType))';

export async function findGestorFolders(accessToken: string): Promise<DriveFolderRef[]> {
  const qExact = encodeURIComponent(`name = 'Gestor' and mimeType = '${FOLDER_MIME}' and trashed = false`);
  const exactData = await driveFetchJson(
    `${DRIVE_API_BASE}/files?q=${qExact}&fields=${encodeURIComponent('files(id,name,modifiedTime)')}&orderBy=modifiedTime desc&pageSize=20&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    accessToken
  );

  const exactFiles: any[] = Array.isArray(exactData?.files) ? exactData.files : [];
  if (exactFiles.length > 0) {
    return exactFiles.map((f) => ({ id: String(f.id), name: String(f.name) }));
  }

  // Fallback tolerante (p.ej. "gestor", "Carpeta Gestor", etc.)
  const qContains = encodeURIComponent(`name contains 'Gestor' and mimeType = '${FOLDER_MIME}' and trashed = false`);
  const containsData = await driveFetchJson(
    `${DRIVE_API_BASE}/files?q=${qContains}&fields=${encodeURIComponent('files(id,name,modifiedTime)')}&orderBy=modifiedTime desc&pageSize=20&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    accessToken
  );

  const containsFiles: any[] = Array.isArray(containsData?.files) ? containsData.files : [];
  return containsFiles
    .sort((a, b) => {
      const aExact = String(a?.name || '').trim().toLowerCase() === 'gestor' ? 0 : 1;
      const bExact = String(b?.name || '').trim().toLowerCase() === 'gestor' ? 0 : 1;
      return aExact - bExact;
    })
    .map((f) => ({ id: String(f.id), name: String(f.name) }));
}

export async function listDriveFolderContents(
  accessToken: string,
  options: {
    folderId?: string;
    searchQuery?: string;
    includeUnsupportedFiles?: boolean;
  } = {}
): Promise<DriveCatalogItem[]> {
  const { folderId = 'root', searchQuery = '', includeUnsupportedFiles = false } = options;
  const trimmedSearch = searchQuery.trim();

  let query = '';
  if (trimmedSearch) {
    const safe = escapeDriveQueryValue(trimmedSearch);
    query =
      folderId && folderId !== 'all' && folderId !== 'root'
        ? `'${escapeDriveQueryValue(folderId)}' in parents and name contains '${safe}' and trashed = false`
        : `name contains '${safe}' and trashed = false`;
  } else if (folderId === 'all') {
    query = `trashed = false`;
  } else {
    query = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
  }

  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=${encodeURIComponent(FILE_FIELDS)}&orderBy=folder,modifiedTime desc&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const data = await driveFetchJson(url, accessToken);
  const rawFiles: any[] = Array.isArray(data?.files) ? data.files : [];

  const mapped = rawFiles.map(classifyDriveFile);
  const filtered = includeUnsupportedFiles
    ? mapped
    : mapped.filter((item) => item.isFolder || item.isSupportedCatalog);

  return filtered.sort((a, b) => {
    if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
    const ta = a.modifiedTime ? Date.parse(a.modifiedTime) : 0;
    const tb = b.modifiedTime ? Date.parse(b.modifiedTime) : 0;
    return tb - ta;
  });
}

export async function downloadDriveItemAsFile(
  accessToken: string,
  item: DriveCatalogItem
): Promise<File> {
  const fileId = encodeURIComponent(item.targetId || item.id);

  let downloadUrl = `${DRIVE_API_BASE}/files/${fileId}?alt=media&supportsAllDrives=true`;
  let outputFileName = item.name;
  let fallbackMime = item.mimeType || 'application/octet-stream';

  if (item.mimeType === GOOGLE_SHEET_MIME) {
    const exportMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    downloadUrl = `${DRIVE_API_BASE}/files/${fileId}/export?mimeType=${encodeURIComponent(exportMime)}`;
    if (!outputFileName.toLowerCase().endsWith('.xlsx')) {
      outputFileName = `${outputFileName}.xlsx`;
    }
    fallbackMime = exportMime;
  } else if (item.mimeType === GOOGLE_DOC_MIME) {
    const exportMime = 'text/plain';
    downloadUrl = `${DRIVE_API_BASE}/files/${fileId}/export?mimeType=${encodeURIComponent(exportMime)}`;
    if (!outputFileName.toLowerCase().endsWith('.txt')) {
      outputFileName = `${outputFileName}.txt`;
    }
    fallbackMime = exportMime;
  }

  const res = await fetch(downloadUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }

  if (!res.ok) {
    let message = `No se pudo descargar "${item.name}" desde Google Drive (HTTP ${res.status}).`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    if (res.status === 403 && /insufficient|scope|token|auth/i.test(message)) {
      throw new DriveAuthExpiredError(message);
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  return new File([blob], outputFileName, {
    type: blob.type || fallbackMime,
    lastModified: item.modifiedTime ? Date.parse(item.modifiedTime) : Date.now(),
  });
}

export function formatDriveBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
