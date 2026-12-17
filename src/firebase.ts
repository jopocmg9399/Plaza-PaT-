import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  initializeAuth, 
  browserLocalPersistence, 
  indexedDBLocalPersistence, 
  browserPopupRedirectResolver, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut,
  type Auth 
} from 'firebase/auth';
import { 
  initializeFirestore, 
  getFirestore,
  persistentLocalCache, 
  persistentMultipleTabManager,
  memoryLocalCache,
  enableIndexedDbPersistence, 
  disableNetwork,
  enableNetwork,
  doc,
  getDocFromServer,
  Firestore
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { toast } from 'sonner';

// Initialize or retrieve Firebase App safely
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Services with offline persistence support and resilient fallback
let authInstance: Auth;
try {
  authInstance = getAuth(app);
} catch (_authErr) {
  try {
    authInstance = initializeAuth(app, {
      persistence: typeof window !== 'undefined'
        ? [indexedDBLocalPersistence, browserLocalPersistence]
        : undefined,
      popupRedirectResolver: typeof window !== 'undefined'
        ? browserPopupRedirectResolver
        : undefined,
    });
  } catch (_initErr) {
    console.warn('[Firebase Auth] Resilient mock auth initialized');
    authInstance = {
      app,
      name: app.name,
      config: app.options,
      currentUser: null,
      onAuthStateChanged: (callback: any) => {
        const local = getLocalSessionUser();
        callback(local || null);
        const handler = (e: any) => callback(e?.detail || null);
        if (typeof window !== 'undefined') {
          window.addEventListener('pati_auth_changed', handler);
        }
        return () => {
          if (typeof window !== 'undefined') {
            window.removeEventListener('pati_auth_changed', handler);
          }
        };
      },
      signOut: async () => {},
    } as unknown as Auth;
  }
}

export const auth: Auth = authInstance;

const rawDatabaseId = (firebaseConfig as any).firestoreDatabaseId;
const firestoreDatabaseId = rawDatabaseId && rawDatabaseId !== '(default)' ? rawDatabaseId : undefined;

const TRANSPORT_PREF_KEY = 'pati_fs_transport_pref';
const TRANSPORT_RECOVERED_KEY = 'pati_fs_transport_recovered';

const getSavedTransportPref = (): 'proxy' | 'direct' | null => {
  if (typeof window === 'undefined') return null;
  try {
    const val = sessionStorage.getItem(TRANSPORT_PREF_KEY);
    return val === 'direct' || val === 'proxy' ? val : null;
  } catch {
    return null;
  }
};

const savedTransportPref = getSavedTransportPref();
const canUseProxyHost =
  typeof window !== 'undefined' &&
  (window as any).__PATI_FS_PROXY__ !== false &&
  (window.location.protocol === 'http:' || window.location.protocol === 'https:');

const isProxiedExternalHost =
  typeof window !== 'undefined' &&
  !window.location.hostname.endsWith('.run.app') &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

// En hosts proxied externos (p.ej. *.workers.dev desde Cuba sin VPN) priorizamos /api/fs-proxy;
// en vista previa (*.run.app / localhost) priorizamos conexión directa con fallback automático al proxy.
const useServerFirestoreProxy =
  canUseProxyHost &&
  (savedTransportPref === 'proxy' || (savedTransportPref !== 'direct' && isProxiedExternalHost));

const buildFirestoreNetworkSettings = (useProxy: boolean) =>
  useProxy && typeof window !== 'undefined'
    ? {
        host: `${window.location.host}/api/fs-proxy`,
        ssl: window.location.protocol === 'https:',
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 5 },
      }
    : {
        experimentalAutoDetectLongPolling: true,
      };

const firestoreNetworkSettings = buildFirestoreNetworkSettings(useServerFirestoreProxy);

let firestoreInstance: Firestore;

try {
  firestoreInstance = initializeFirestore(
    app,
    {
      localCache: typeof window !== 'undefined'
        ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
        : memoryLocalCache(),
      ...firestoreNetworkSettings,
    },
    firestoreDatabaseId
  );
} catch (_e) {
  try {
    firestoreInstance = initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        ...firestoreNetworkSettings,
      },
      firestoreDatabaseId
    );
  } catch (_memErr) {
    firestoreInstance = firestoreDatabaseId 
      ? getFirestore(app, firestoreDatabaseId) 
      : getFirestore(app);
  }
}

export const db: Firestore = firestoreInstance;

async function probeFirestoreRestReachability(useProxy: boolean, timeoutMs = 3500): Promise<'ok' | 'config_error' | 'network_error'> {
  if (typeof window === 'undefined') return 'network_error';
  const dbId = encodeURIComponent(firestoreDatabaseId || '(default)');
  const projectId = encodeURIComponent(firebaseConfig.projectId);
  const apiKey = encodeURIComponent(firebaseConfig.apiKey);
  const base = useProxy
    ? `${window.location.origin}/api/fs-proxy`
    : 'https://firestore.googleapis.com';
  const url = `${base}/v1/projects/${projectId}/databases/${dbId}/documents/test/connection?key=${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (res.status === 200 || res.status === 404) {
      return 'ok';
    }
    if (res.status === 400 || res.status === 403) {
      return 'config_error';
    }
    return 'network_error';
  } catch {
    return 'network_error';
  } finally {
    clearTimeout(timer);
  }
}

function scheduleBackgroundNetworkRecovery() {
  if (typeof window === 'undefined') return;
  let recovered = false;
  const tryRestore = async () => {
    if (recovered) return;
    const status = await probeFirestoreRestReachability(useServerFirestoreProxy, 3000);
    if (status === 'ok') {
      recovered = true;
      window.removeEventListener('online', onOnline);
      await enableNetwork(db).catch(() => {});
      return;
    }
    if (canUseProxyHost) {
      const altStatus = await probeFirestoreRestReachability(!useServerFirestoreProxy, 3000);
      if (altStatus === 'ok') {
        recovered = true;
        window.removeEventListener('online', onOnline);
        try {
          const alreadyRecovered = sessionStorage.getItem(TRANSPORT_RECOVERED_KEY) === '1';
          sessionStorage.setItem(TRANSPORT_PREF_KEY, !useServerFirestoreProxy ? 'proxy' : 'direct');
          if (!alreadyRecovered) {
            sessionStorage.setItem(TRANSPORT_RECOVERED_KEY, '1');
            window.location.reload();
            return;
          }
        } catch {
          // ignore
        }
        await enableNetwork(db).catch(() => {});
      }
    }
  };
  const onOnline = () => {
    void tryRestore();
  };
  window.addEventListener('online', onOnline);
  window.setTimeout(() => {
    if (!recovered) void tryRestore();
  }, 15000);
}

export async function testConnection() {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await disableNetwork(db).catch(() => {});
    scheduleBackgroundNetworkRecovery();
    return;
  }

  try {
    // Verificación rápida por REST (<3.5s) antes de esperar el timeout de 10s de WebChannel
    const currentStatus = await probeFirestoreRestReachability(useServerFirestoreProxy, 3500);
    if (currentStatus === 'config_error') {
      console.error('Please check your Firebase configuration.');
      return;
    }

    if (currentStatus === 'network_error') {
      const alreadyRecovered = sessionStorage.getItem(TRANSPORT_RECOVERED_KEY) === '1';
      if (!alreadyRecovered && canUseProxyHost) {
        const alternateUseProxy = !useServerFirestoreProxy;
        const alternateStatus = await probeFirestoreRestReachability(alternateUseProxy, 3500);
        if (alternateStatus === 'ok') {
          sessionStorage.setItem(TRANSPORT_PREF_KEY, alternateUseProxy ? 'proxy' : 'direct');
          sessionStorage.setItem(TRANSPORT_RECOVERED_KEY, '1');
          window.location.reload();
          return;
        }
      }
      // Ningún transporte responde rápido en este momento: pasamos a modo offline limpio antes de los 10s
      await disableNetwork(db).catch(() => {});
      scheduleBackgroundNetworkRecovery();
      return;
    }

    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      try {
        const alreadyRecovered = sessionStorage.getItem(TRANSPORT_RECOVERED_KEY) === '1';
        if (!alreadyRecovered && canUseProxyHost) {
          const alternateUseProxy = !useServerFirestoreProxy;
          const alternateStatus = await probeFirestoreRestReachability(alternateUseProxy, 3500);
          if (alternateStatus === 'ok') {
            sessionStorage.setItem(TRANSPORT_PREF_KEY, alternateUseProxy ? 'proxy' : 'direct');
            sessionStorage.setItem(TRANSPORT_RECOVERED_KEY, '1');
            window.location.reload();
            return;
          }
        }
        const currentRestStatus = await probeFirestoreRestReachability(useServerFirestoreProxy, 3500);
        if (currentRestStatus === 'ok') {
          console.warn('[Firebase] Canal en tiempo real lento; sincronización activa vía respaldo REST/servidor.');
          return;
        }
        if (currentRestStatus === 'network_error') {
          await disableNetwork(db).catch(() => {});
          scheduleBackgroundNetworkRecovery();
          return;
        }
      } catch {
        // ignore storage/probe errors
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export { enableIndexedDbPersistence };

export const SCOPES = ['https://www.googleapis.com/auth/drive.readonly'];

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Token de acceso a Google Workspace en memoria únicamente (nunca en localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenUid: string | null = null;

if (typeof auth.onAuthStateChanged === 'function') {
  auth.onAuthStateChanged((user) => {
    if (!user || (cachedDriveTokenUid && user.uid !== cachedDriveTokenUid)) {
      cachedDriveAccessToken = null;
      cachedDriveTokenUid = null;
    }
  });
}

export const getDriveAccessToken = (): string | null => {
  if (!cachedDriveAccessToken) return null;
  const currentUid = auth.currentUser?.uid || null;
  if (cachedDriveTokenUid && currentUid && cachedDriveTokenUid !== currentUid) {
    cachedDriveAccessToken = null;
    cachedDriveTokenUid = null;
    return null;
  }
  return cachedDriveAccessToken;
};

export const clearDriveAccessToken = () => {
  cachedDriveAccessToken = null;
  cachedDriveTokenUid = null;
};

export const LOCAL_AUTH_STORAGE_KEY = 'pati_auth_session';
const PROTECTED_OWNER_EMAIL = 'jopocmg9399@gmail.com';
const PROTECTED_OWNER_UID = 'owner_jopocmg9399';

export interface FallbackUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
  isFallback: boolean;
}

export const isIdentityToolkitBlockedError = (error: any): boolean => {
  const msg = (error?.message || String(error || '')).toLowerCase();
  const code = (error?.code || '').toLowerCase();
  return (
    code.includes('identitytoolkit') ||
    code.includes('api-key-service-blocked') ||
    code.includes('unauthorized-domain') ||
    msg.includes('identitytoolkit') ||
    msg.includes('projectconfigservice') ||
    msg.includes('getprojectconfig') ||
    msg.includes('are-blocked') ||
    msg.includes('api_key_service_blocked') ||
    msg.includes('createauthuri')
  );
};

export const clearLocalSessionStorage = () => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LOCAL_AUTH_STORAGE_KEY);
  } catch {
    // ignore storage access issues
  }
};

export const setLocalSessionUser = (user: FallbackUser | null) => {
  if (typeof window === 'undefined') return;
  if (user) {
    // Nunca permitir suplantación local del propietario de la plataforma
    const normalizedEmail = (user.email || '').toLowerCase().trim();
    if (normalizedEmail === PROTECTED_OWNER_EMAIL || user.uid === PROTECTED_OWNER_UID) {
      clearLocalSessionStorage();
      window.dispatchEvent(new CustomEvent('pati_auth_changed', { detail: auth.currentUser || null }));
      return;
    }
    localStorage.setItem(LOCAL_AUTH_STORAGE_KEY, JSON.stringify(user));
    window.dispatchEvent(new CustomEvent('pati_auth_changed', { detail: user }));
  } else {
    clearLocalSessionStorage();
    window.dispatchEvent(new CustomEvent('pati_auth_changed', { detail: auth.currentUser || null }));
  }
};

export const getLocalSessionUser = (): FallbackUser | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FallbackUser;
    const normalizedEmail = (parsed?.email || '').toLowerCase().trim();
    // Purgar automáticamente sesiones antiguas o predeterminadas del propietario
    if (!parsed || normalizedEmail === PROTECTED_OWNER_EMAIL || parsed.uid === PROTECTED_OWNER_UID) {
      localStorage.removeItem(LOCAL_AUTH_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const PERSISTENT_DEMO_UID_KEY = 'pati_persistent_demo_uid';

export const loginAsDemoMerchant = (customName?: string, customEmail?: string) => {
  const cleanName = (customName || '').trim() || 'Emprendedor Demo';
  const cleanEmail = (customEmail || '').trim().toLowerCase();
  if (cleanEmail === PROTECTED_OWNER_EMAIL) {
    toast.error('Para acceder como propietario de la plaza debes iniciar sesión verificada con Google.');
    return null;
  }
  let persistentUid = '';
  if (typeof window !== 'undefined') {
    try {
      persistentUid = localStorage.getItem(PERSISTENT_DEMO_UID_KEY) || '';
      if (!persistentUid || !persistentUid.startsWith('demo_merchant_')) {
        const suffix = Math.random().toString(36).substring(2, 8);
        persistentUid = `demo_merchant_${suffix}`;
        localStorage.setItem(PERSISTENT_DEMO_UID_KEY, persistentUid);
      }
    } catch {}
  }
  if (!persistentUid) {
    persistentUid = `demo_merchant_${Math.random().toString(36).substring(2, 8)}`;
  }
  const suffix = persistentUid.replace('demo_merchant_', '') || 'demo';
  const demoUser: FallbackUser = {
    uid: persistentUid,
    email: cleanEmail || `demo.${suffix}@tienda.pati`,
    displayName: cleanName,
    photoURL: '',
    emailVerified: false,
    isFallback: true,
  };
  setLocalSessionUser(demoUser);
  return { user: demoUser, isFallback: true };
};

// Auth Helpers
let inFlightGoogleLogin: Promise<any> | null = null;
let inFlightGoogleLoginStartedAt = 0;

export const loginWithGoogle = async (_roleIntent: 'customer' | 'owner' = 'customer') => {
  const now = Date.now();
  // Evitar solo clics dobles accidentales (< 1500ms); nunca bloquear reintentos manuales del usuario
  if (inFlightGoogleLogin && now - inFlightGoogleLoginStartedAt < 1500) {
    try {
      return await inFlightGoogleLogin;
    } catch {
      return null;
    }
  }

  let currentAttempt: Promise<any> | null = null;
  try {
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    clearLocalSessionStorage();
    currentAttempt = signInWithPopup(auth, googleProvider);
    inFlightGoogleLogin = currentAttempt;
    inFlightGoogleLoginStartedAt = now;

    const result = await currentAttempt;
    clearLocalSessionStorage();
    if (result?.user && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_auth_changed', { detail: result.user }));
    }
    return result;
  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    const errorCode = error?.code || '';
    if (errorCode === 'auth/popup-closed-by-user' || errorCode === 'auth/cancelled-popup-request') {
      console.info('Google sign-in popup was closed or superseded.');
      return null;
    }

    if (errorCode === 'auth/popup-blocked') {
      toast.error(
        'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.',
        { duration: 6000 }
      );
      return null;
    }

    if (isIdentityToolkitBlockedError(error)) {
      toast.info(
        'El acceso directo con Google no está habilitado en este enlace temporal. Puedes explorar como cliente sin registro o usar el modo Emprendedor Demo en el panel.',
        { duration: 6000 }
      );
      return null;
    }

    console.error('Error in loginWithGoogle:', errorMsg);
    toast.error(`Error al iniciar sesión con Google: ${errorMsg}`);
    return null;
  } finally {
    if (inFlightGoogleLogin === currentAttempt) {
      inFlightGoogleLogin = null;
      inFlightGoogleLoginStartedAt = 0;
    }
  }
};

export const connectGoogleDriveWithPopup = async (): Promise<{
  accessToken: string;
  userEmail: string;
  userName: string;
} | null> => {
  const driveProvider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => driveProvider.addScope(scope));
  driveProvider.setCustomParameters({
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
  });

  try {
    const result = await signInWithPopup(auth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    if (!accessToken) {
      throw new Error('Google no devolvió un token de acceso para Drive. Intenta autorizar los permisos de lectura.');
    }

    cachedDriveAccessToken = accessToken;
    cachedDriveTokenUid = result.user?.uid || null;
    clearLocalSessionStorage();

    if (result?.user && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_auth_changed', { detail: result.user }));
    }

    return {
      accessToken,
      userEmail: result.user?.email || '',
      userName: result.user?.displayName || result.user?.email || 'Cuenta Google',
    };
  } catch (error: any) {
    const errorCode = error?.code || '';
    if (errorCode === 'auth/popup-closed-by-user' || errorCode === 'auth/cancelled-popup-request') {
      return null;
    }
    if (errorCode === 'auth/popup-blocked') {
      throw new Error('Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes e inténtalo de nuevo.');
    }
    if (isIdentityToolkitBlockedError(error)) {
      throw new Error('El acceso directo con Google Drive no está habilitado en este dominio temporal.');
    }
    throw new Error(error?.message || 'No se pudo conectar con Google Drive.');
  }
};

export const switchGoogleAccount = async () => {
  clearDriveAccessToken();
  clearLocalSessionStorage();
  return loginWithGoogle('customer');
};

export const logout = async () => {
  clearDriveAccessToken();
  clearLocalSessionStorage();
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Error during logout:', error);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pati_auth_changed', { detail: null }));
  }
};

export async function getAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  try {
    const currentUser = auth.currentUser;
    if (currentUser && typeof currentUser.getIdToken === 'function') {
      const token = await currentUser.getIdToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
  } catch {
    // Offline or unauthenticated fallback
  }
  return headers;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
