/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "./context/ThemeContext";
import { CartProvider } from "./context/CartContext";
import { DataSaverProvider } from "./context/DataSaverContext";
import { VpnProvider } from "./context/VpnContext";
import PaTiCartButton from "./components/PaTiCartButton";
import DemoWhatsAppSimulatorModal from "./components/DemoWhatsAppSimulatorModal";
import NavigationProgressBar from "./components/NavigationProgressBar";

const PlatformHome = lazy(() => import("./pages/PlatformHome"));
const Catalog = lazy(() => import("./pages/Catalog"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import TrackOrder from "./pages/TrackOrder";
const StorePolicyPage = lazy(() => import("./pages/StorePolicyPage"));
const PatiPlusLanding = lazy(() => import("./pages/PatiPlusLanding"));
const AboutUs = lazy(() => import("./pages/AboutUs"));

function PageLoadingFallback() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] w-full px-4 text-center">
      <div className="h-10 w-10 rounded-full border-3 border-amber-500/20 border-t-amber-500 animate-spin mb-4" />
      <span className="text-xs font-black tracking-wider text-muted-foreground animate-pulse">
        CARGANDO EXPERIENCIA <span className="normal-case">PaTí</span>...
      </span>
    </div>
  );
}

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: "instant"
    });
  }, [pathname, search]);
  return null;
}

function UtmTracker() {
  const location = useLocation();
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(location.search);
      const utmSource = searchParams.get("utm_source");
      const utmMedium = searchParams.get("utm_medium");
      const utmCampaign = searchParams.get("utm_campaign");
      const utmContent = searchParams.get("utm_content");
      const utmTerm = searchParams.get("utm_term");
      if (utmSource || utmCampaign) {
        const utmData = {
          utm_source: utmSource || "",
          utm_medium: utmMedium || "",
          utm_campaign: utmCampaign || "",
          utm_content: utmContent || "",
          utm_term: utmTerm || "",
          capturedAt: new Date().toISOString(),
          landingPath: location.pathname
        };
        localStorage.setItem("pati_utm_data", JSON.stringify(utmData));
        sessionStorage.setItem("pati_utm_data", JSON.stringify(utmData));
      }
    } catch (e) {
      // safe fallback
    }
  }, [location.search, location.pathname]);
  return null;
}

function GlobalFloatingCart() {
  const { pathname } = useLocation();
  const path = pathname.toLowerCase();
  const hideCart =
    path === "/" ||
    path === "/landing" ||
    path === "/patiplus" ||
    path === "/pati-plus" ||
    path === "/pati+" ||
    path === "/prosales" ||
    path === "/vender" ||
    path === "/unete" ||
    path.startsWith("/cart") ||
    path.startsWith("/carrito") ||
    path.startsWith("/checkout") ||
    path.startsWith("/dashboard") ||
    path.startsWith("/panel") ||
    path.startsWith("/admin");

  if (hideCart) return null;
  return <PaTiCartButton variant="floating" />;
}

export default function App() {
  return (
    <ThemeProvider>
      <DataSaverProvider>
        <VpnProvider>
          <CartProvider>
            <Router>
              <NavigationProgressBar />
              <ScrollToTop />
              <UtmTracker />
              <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground font-sans antialiased transition-colors duration-300">
                <Suspense fallback={<PageLoadingFallback />}>
                  <Routes>
                    <Route path="/" element={<PatiPlusLanding />} />
                    <Route path="/plaza" element={<PlatformHome />} />
                    <Route path="/Plaza" element={<PlatformHome />} />
                    <Route path="/tiendas" element={<PlatformHome />} />
                    <Route path="/directorio" element={<PlatformHome />} />
                    <Route path="/nosotros" element={<AboutUs />} />
                    <Route path="/about" element={<AboutUs />} />
                    <Route path="/patiplus" element={<PatiPlusLanding />} />
                    <Route path="/pati-plus" element={<PatiPlusLanding />} />
                    <Route path="/pati+" element={<PatiPlusLanding />} />
                    <Route path="/prosales" element={<PatiPlusLanding />} />
                    <Route path="/vender" element={<PatiPlusLanding />} />
                    <Route path="/unete" element={<PatiPlusLanding />} />
                    <Route path="/landing" element={<PatiPlusLanding />} />
                    <Route path="/Landing" element={<PatiPlusLanding />} />
                    <Route path="/seguir-pedido" element={<TrackOrder />} />
                    <Route path="/track-order" element={<TrackOrder />} />
                    <Route path="/store/:storeSlug/product/:productId" element={<ProductDetail />} />
                    <Route path="/tienda/:storeSlug/producto/:productId" element={<ProductDetail />} />
                    <Route path="/product/:productId" element={<ProductDetail />} />
                    <Route path="/store/:storeSlug/politicas/:policyType" element={<StorePolicyPage />} />
                    <Route path="/store/:storeSlug" element={<Catalog />} />
                    <Route path="/store" element={<Catalog />} />
                    <Route path="/tienda/:storeSlug" element={<Catalog />} />
                    <Route path="/tienda" element={<Catalog />} />
                    <Route path="/preview/:storeSlug" element={<Catalog />} />
                    <Route path="/preview" element={<Catalog />} />
                    <Route path="/vista-previa/:storeSlug" element={<Catalog />} />
                    <Route path="/vista-previa" element={<Catalog />} />
                    <Route path="/visita-previa/:storeSlug" element={<Catalog />} />
                    <Route path="/visita-previa" element={<Catalog />} />
                    <Route path="/pati/:storeSlug" element={<Catalog />} />
                    <Route path="/p/:storeSlug" element={<Catalog />} />
                    <Route path="/pati-:storeSlug" element={<Catalog />} />
                    <Route path="/Cart" element={<Cart />} />
                    <Route path="/cart" element={<Cart />} />
                    <Route path="/carrito" element={<Cart />} />
                    <Route path="/Carrito" element={<Cart />} />
                    <Route path="/Checkout" element={<Checkout />} />
                    <Route path="/checkout" element={<Checkout />} />
                    <Route path="/Dashboard/*" element={<Dashboard />} />
                    <Route path="/dashboard/*" element={<Dashboard />} />
                    <Route path="/panel/*" element={<Dashboard />} />
                    <Route path="/admin/*" element={<Dashboard />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
                <GlobalFloatingCart />
                <DemoWhatsAppSimulatorModal />
                <Toaster position="top-center" />
              </div>
            </Router>
          </CartProvider>
        </VpnProvider>
      </DataSaverProvider>
    </ThemeProvider>
  );
}
