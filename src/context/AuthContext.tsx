import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { 
  auth, 
  getLocalSessionUser, 
  clearLocalSessionStorage,
  FallbackUser,
  logout as firebaseLogout 
} from '../firebase';

export type AuthUser = (User & { isFallback?: boolean }) | (FallbackUser & Partial<User>);

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAdmin: boolean;
  isPlatformOwner: boolean;
  logout: () => Promise<void>;
  isGcpIdentityToolkitBlocked: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isAdmin: false,
  isPlatformOwner: false,
  logout: async () => {},
  isGcpIdentityToolkitBlocked: false,
});

export const useAuth = () => useContext(AuthContext);

const PLATFORM_OWNER_EMAIL = 'jopocmg9399@gmail.com';

const resolveNormalizedUserEmail = (nextUser: AuthUser | null): string => {
  if (!nextUser) return '';
  const directEmail = typeof nextUser.email === 'string' ? nextUser.email : '';
  const providerEmail = Array.isArray(nextUser.providerData)
    ? nextUser.providerData.find((p) => typeof p?.email === 'string' && p.email.trim())?.email || ''
    : '';
  return (directEmail || providerEmail).toLowerCase().trim();
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => getLocalSessionUser() as AuthUser | null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isPlatformOwner, setIsPlatformOwner] = useState<boolean>(false);
  const [isGcpIdentityToolkitBlocked, setIsGcpIdentityToolkitBlocked] = useState(false);

  const applyUserSession = (nextUser: AuthUser | null) => {
    setUser(nextUser);
    if (nextUser) {
      const isFallback = Boolean((nextUser as FallbackUser).isFallback);
      const normalizedEmail = resolveNormalizedUserEmail(nextUser);
      const isEmailVerified = (nextUser as User).emailVerified !== false;
      const isOwner = !isFallback && isEmailVerified && normalizedEmail === PLATFORM_OWNER_EMAIL;
      setIsPlatformOwner(isOwner);
      setIsAdmin(isOwner);
      if (isFallback) {
        setIsGcpIdentityToolkitBlocked(true);
      } else {
        setIsGcpIdentityToolkitBlocked(false);
      }
    } else {
      setIsPlatformOwner(false);
      setIsAdmin(false);
    }
  };

  useEffect(() => {
    const initialLocal = getLocalSessionUser();
    if (initialLocal) {
      applyUserSession(initialLocal as AuthUser);
      setLoading(false);
    }

    const handleLocalSessionChange = (e: Event) => {
      const customEvent = e as CustomEvent<AuthUser | null>;
      const newUser = customEvent.detail ?? null;
      if (newUser) {
        applyUserSession(newUser);
      } else {
        applyUserSession(auth.currentUser ? (auth.currentUser as AuthUser) : null);
      }
    };
    window.addEventListener('pati_auth_changed', handleLocalSessionChange);

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        clearLocalSessionStorage();
        applyUserSession(firebaseUser);
      } else {
        const currentLocal = getLocalSessionUser();
        applyUserSession(currentLocal ? (currentLocal as AuthUser) : null);
      }
      setLoading(false);
    });

    return () => {
      window.removeEventListener('pati_auth_changed', handleLocalSessionChange);
      unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    await firebaseLogout();
    applyUserSession(null);
  };

  return (
    <AuthContext.Provider 
      value={{ 
        user, 
        loading, 
        isAdmin, 
        isPlatformOwner,
        logout: handleLogout,
        isGcpIdentityToolkitBlocked
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
