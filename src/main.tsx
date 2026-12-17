import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { AuthProvider } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { registerServiceWorker } from './registerSW';
import { seedInitialFirestoreData } from './utils/seedDatabase';

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ErrorBoundary>
    </StrictMode>,
  );

  // Marcar aplicación como montada exitosamente
  if (typeof window !== 'undefined') {
    (window as any).__appLoaded = true;
  }

  // Inicializar servicios en segundo plano sin competir con la carga inicial ni Firestore
  setTimeout(() => {
    try {
      seedInitialFirestoreData().catch((err) => {
        console.warn('Advertencia en inicialización de datos de prueba:', err);
      });
    } catch (err) {
      console.warn('Advertencia en seedInitialFirestoreData:', err);
    }
  }, 400);

  setTimeout(() => {
    try {
      registerServiceWorker();
    } catch (err) {
      console.warn('Advertencia en registro de Service Worker:', err);
    }
  }, 1500);
} else {
  console.error('No se encontró el elemento root en el DOM');
}
