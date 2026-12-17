import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '../context/AuthContext';
import { loginWithGoogle, switchGoogleAccount, logout } from '../firebase';
import {
  User,
  LogIn,
  LogOut,
  Shield,
  Store,
  LayoutDashboard,
  ShoppingBag,
  Heart,
  MapPin,
  Award,
  Search,
  ExternalLink,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  getSavedCustomerProfile,
  saveCustomerProfile,
  getFavoriteProducts,
  toggleFavoriteProduct,
  FavoriteProductEntry,
} from '../utils/customerAccount';
import {
  getSavedCustomerOrders,
  normalizeOrderStatusLabel,
} from '../utils/orderTracking';
import {
  getAllLoyaltyBalances,
  getTotalLoyaltyPointsAcrossStores,
  StoreLoyaltyState,
} from '../utils/loyaltyPoints';
import { Order } from '../types';

export default function UserProfileDialog() {
  const [open, setOpen] = useState(false);
  const { user, isAdmin, isPlatformOwner } = useAuth();
  const [activeTab, setActiveTab] = useState<'orders' | 'favorites' | 'profile' | 'points'>('orders');
  const [showMerchantAccess, setShowMerchantAccess] = useState(false);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);

  const [orders, setOrders] = useState<Order[]>([]);
  const [favorites, setFavorites] = useState<FavoriteProductEntry[]>([]);
  const [loyaltyStores, setLoyaltyStores] = useState<StoreLoyaltyState[]>([]);
  const [totalPoints, setTotalPoints] = useState(0);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [municipality, setMunicipality] = useState('');

  const syncAccountData = () => {
    setOrders(getSavedCustomerOrders());
    setFavorites(getFavoriteProducts());
    setLoyaltyStores(getAllLoyaltyBalances());
    setTotalPoints(getTotalLoyaltyPointsAcrossStores());
    const prof = getSavedCustomerProfile();
    setName(prof.name || '');
    setPhone(prof.phone || '');
    setAddress(prof.address || '');
    setMunicipality(prof.municipality || '');
  };

  useEffect(() => {
    if (open) {
      syncAccountData();
    }
    const handler = () => syncAccountData();
    window.addEventListener('pati_orders_updated', handler);
    window.addEventListener('pati_favorites_updated', handler);
    window.addEventListener('pati_loyalty_updated', handler);
    window.addEventListener('pati_customer_profile_updated', handler);
    return () => {
      window.removeEventListener('pati_orders_updated', handler);
      window.removeEventListener('pati_favorites_updated', handler);
      window.removeEventListener('pati_loyalty_updated', handler);
      window.removeEventListener('pati_customer_profile_updated', handler);
    };
  }, [open]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    saveCustomerProfile({ name: name.trim(), phone: phone.trim(), address: address.trim(), municipality: municipality.trim() });
    toast.success('Tus datos de entrega se guardaron para futuros pedidos');
  };

  const isMerchantSession = Boolean(user && (isAdmin || isPlatformOwner));

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setOpen(true)}
        className="rounded-full w-9 h-9 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors relative"
        aria-label="Mi Cuenta"
        title={isMerchantSession ? 'Cuenta de Administrador' : 'Mi Cuenta de Cliente (Pedidos, Favoritos y Puntos)'}
      >
        {user?.photoURL ? (
          <img
            src={user.photoURL}
            alt={user.displayName || 'Usuario'}
            className="w-7 h-7 rounded-full object-cover border border-border"
          />
        ) : (
          <User className="w-4 h-4" />
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90dvh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-4 sm:p-5 pb-3 pr-10 border-b border-border bg-muted/30 min-w-0">
            <DialogTitle className="flex items-center gap-2 min-w-0">
              <User className="w-5 h-5 text-primary shrink-0" />
              <span className="truncate">{isMerchantSession ? 'Cuenta de Tienda / Admin' : 'Mi Cuenta PaTí'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {isMerchantSession
                ? 'Sesión administrativa activa. Puedes acceder al panel privado de tu negocio.'
                : 'Consulta tus pedidos, favoritos, puntos de fidelidad y datos guardados sin necesidad de registro.'}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4 min-w-0">
            {/* Si está autenticado como Admin / Dueño de tienda */}
            {isMerchantSession && user ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-border">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Usuario'}
                      className="w-12 h-12 rounded-full object-cover border"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-lg">
                      {(user.displayName || user.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-foreground truncate">
                      {user.displayName || 'Administrador PaTí'}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                    <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                      <Shield className="w-3 h-3" />
                      {isPlatformOwner ? 'SuperAdmin Plaza' : 'Administrador de Tienda'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <Link to="/Dashboard" onClick={() => setOpen(false)} className="w-full min-w-0">
                    <Button variant="outline" className="w-full justify-start gap-2 h-auto min-h-10 py-2 whitespace-normal text-left">
                      <LayoutDashboard className="w-4 h-4 text-primary shrink-0" />
                      <span>{isPlatformOwner ? 'Administrar Plaza (Panel Global)' : 'Ir al Panel de Administración (Dashboard)'}</span>
                    </Button>
                  </Link>
                  <Link to="/patiplus" onClick={() => setOpen(false)} className="w-full min-w-0">
                    <Button variant="outline" className="w-full justify-start gap-2 h-auto min-h-10 py-2 whitespace-normal text-left">
                      <Store className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Crear Nueva Tienda en PaTí</span>
                    </Button>
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    className="w-full gap-2 text-xs"
                    onClick={async () => {
                      const res = await switchGoogleAccount();
                      if (res) {
                        toast.success('Cuenta cambiada correctamente');
                        setOpen(false);
                      }
                    }}
                  >
                    <LogIn className="w-4 h-4" />
                    Cambiar de Cuenta
                  </Button>
                  <Button
                    variant="destructive"
                    className="w-full gap-2 text-xs"
                    onClick={async () => {
                      await logout();
                      toast.success('Sesión administrativa cerrada. Vista pública restaurada.');
                      setOpen(false);
                    }}
                  >
                    <LogOut className="w-4 h-4" />
                    Cerrar Sesión
                  </Button>
                </div>
              </div>
            ) : (
              /* Vista normal de Cliente / Usuario */
              <div className="space-y-4">
                {/* Account / Customer Quick Header */}
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-gradient-to-r from-primary/10 via-amber-500/5 to-transparent border border-primary/20">
                  <div className="flex items-center gap-3 min-w-0">
                    {user?.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Usuario'}
                        className="h-10 w-10 rounded-full object-cover border shrink-0"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-full bg-primary text-white font-black flex items-center justify-center shrink-0">
                        {(user?.displayName || name || user?.email || 'C')[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-black text-foreground truncate">
                        {user?.displayName || name || 'Cliente PaTí'}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {user?.email || (phone ? `Tel: ${phone}` : 'Guarda tus datos para pedir en segundos')}
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-amber-500 text-slate-950 font-black text-[10px] shrink-0">
                    <Award className="w-3 h-3 mr-1" /> {totalPoints} pts
                  </Badge>
                </div>

                {user && (
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-muted/40 border border-border">
                    <Link to="/Dashboard" onClick={() => setOpen(false)} className="flex-1 min-w-[140px]">
                      <Button variant="outline" size="sm" className="w-full h-8 text-xs font-bold gap-1.5">
                        <LayoutDashboard className="w-3.5 h-3.5 text-primary" />
                        Panel de Mi Tienda
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs font-bold gap-1.5"
                      onClick={async () => {
                        const res = await switchGoogleAccount();
                        if (res) {
                          toast.success('Cuenta cambiada correctamente');
                        }
                      }}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      Cambiar Cuenta
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-500/10 gap-1.5"
                      onClick={async () => {
                        await logout();
                        toast.success('Sesión cerrada');
                      }}
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Salir
                    </Button>
                  </div>
                )}

                {/* Tabs */}
                <div className="grid grid-cols-4 gap-1.5 bg-muted/60 p-1 rounded-xl">
                  {[
                    { id: 'orders', label: 'Pedidos', icon: ShoppingBag },
                    { id: 'favorites', label: 'Favoritos', icon: Heart },
                    { id: 'points', label: 'Puntos', icon: Award },
                    { id: 'profile', label: 'Mis Datos', icon: MapPin },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id as any)}
                        className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-[11px] font-bold transition-all ${
                          active
                            ? 'bg-background text-primary shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab 1: Mis Pedidos */}
                {activeTab === 'orders' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">
                        Mis Pedidos Recientes ({orders.length})
                      </span>
                      <Link
                        to="/seguir-pedido"
                        onClick={() => setOpen(false)}
                        className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                      >
                        <Search className="w-3 h-3" />
                        Buscar con # y Teléfono
                      </Link>
                    </div>

                    {orders.length === 0 ? (
                      <div className="text-center py-6 px-4 rounded-2xl border border-dashed border-border space-y-2">
                        <ShoppingBag className="w-8 h-8 text-muted-foreground/50 mx-auto" />
                        <p className="text-xs text-muted-foreground">
                          Aún no tienes pedidos realizados desde este dispositivo.
                        </p>
                        <Link to="/seguir-pedido" onClick={() => setOpen(false)}>
                          <Button variant="outline" size="sm" className="text-xs mt-1 whitespace-normal h-auto min-h-8 py-1.5">
                            Consultar un pedido por código
                          </Button>
                        </Link>
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                        {orders.map((ord) => {
                          const st = normalizeOrderStatusLabel(ord.status);
                          const ordNum = ord.orderNumber || ord.id;
                          return (
                            <div
                              key={ord.id}
                              className="p-3 rounded-xl border border-border bg-card space-y-1.5 min-w-0"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-xs font-black text-foreground break-all">
                                  {ordNum}
                                </span>
                                <Badge variant="secondary" className="text-[10px] font-bold">
                                  {st.label}
                                </Badge>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                <span className="truncate">{ord.storeName || 'Tienda PaTí'} • {ord.items?.length || 0} art.</span>
                                <span className="font-bold text-foreground shrink-0">
                                  ${(ord.totalCUP || ord.total || 0).toLocaleString()} {ord.totalMLC > 0 ? `+ ${ord.totalMLC} MLC` : 'CUP'}
                                </span>
                              </div>
                              <div className="pt-1 flex justify-end">
                                <Link
                                  to={`/seguir-pedido?order=${encodeURIComponent(ordNum)}&phone=${encodeURIComponent(ord.customerPhone || '')}`}
                                  onClick={() => setOpen(false)}
                                  className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                                >
                                  Ver seguimiento <ExternalLink className="w-3 h-3" />
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Favoritos */}
                {activeTab === 'favorites' && (
                  <div className="space-y-2.5">
                    {favorites.length === 0 ? (
                      <div className="text-center py-6 px-4 rounded-2xl border border-dashed border-border space-y-1.5">
                        <Heart className="w-8 h-8 text-muted-foreground/50 mx-auto" />
                        <p className="text-xs text-muted-foreground">
                          Toca el corazón en cualquier producto para guardarlo en tus favoritos.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {favorites.map((fav) => (
                          <div
                            key={fav.productId}
                            className="flex items-center gap-3 p-2.5 rounded-xl border border-border bg-card"
                          >
                            {fav.image && (
                              <img
                                src={fav.image}
                                alt={fav.name}
                                className="w-11 h-11 rounded-lg object-cover shrink-0 border"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <Link
                                to={`/store/${fav.storeSlug || fav.storeId}/product/${fav.productId}`}
                                onClick={() => setOpen(false)}
                                className="text-xs font-bold text-foreground hover:text-primary line-clamp-1"
                              >
                                {fav.name}
                              </Link>
                              <p className="text-[11px] font-black text-primary">
                                ${fav.price.toLocaleString()} {fav.currency}
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-rose-500"
                              onClick={() => {
                                toggleFavoriteProduct({
                                  id: fav.productId,
                                  storeId: fav.storeId,
                                  name: fav.name,
                                  price: fav.price,
                                  currency: fav.currency as any,
                                  description: '',
                                  cost: 0,
                                  category: '',
                                  stock: 0,
                                  active: true,
                                  createdAt: 0,
                                });
                              }}
                              title="Quitar de favoritos"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 3: Puntos de Fidelidad */}
                {activeTab === 'points' && (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-amber-800 dark:text-amber-300">
                          Tu Balance Total de Fidelidad
                        </span>
                        <span className="text-lg font-black text-amber-600 dark:text-amber-400">
                          {totalPoints} pts
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Acumulas puntos automáticamente con cada compra confirmada y puedes canjearlos por descuentos directos en tu Carrito o Checkout.
                      </p>
                    </div>

                    {loyaltyStores.length === 0 ? (
                      <p className="text-xs text-center text-muted-foreground py-4">
                        Completa tu primer pedido para empezar a acumular puntos PaTí.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {loyaltyStores.map((st) => (
                          <div key={st.storeId} className="p-3 rounded-xl border border-border bg-card space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold">{st.storeName}</span>
                              <Badge variant="outline" className="font-black text-amber-600">
                                {st.balance} puntos
                              </Badge>
                            </div>
                            {st.history.slice(0, 2).map((h) => (
                              <div key={h.id} className="flex justify-between text-[10px] text-muted-foreground">
                                <span>{h.description}</span>
                                <span className={h.type === 'earned' ? 'text-emerald-600 font-bold' : 'text-rose-500 font-bold'}>
                                  {h.type === 'earned' ? `+${h.points}` : `-${h.points}`} pts
                                </span>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 4: Mis Datos de Entrega */}
                {activeTab === 'profile' && (
                  <form onSubmit={handleSaveProfile} className="space-y-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">Nombre completo</Label>
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ej: Laura Méndez"
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">Teléfono / WhatsApp</Label>
                      <Input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Ej: 5351234567"
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">Municipio / Reparto</Label>
                      <Input
                        value={municipality}
                        onChange={(e) => setMunicipality(e.target.value)}
                        placeholder="Ej: Vedado, Plaza de la Revolución"
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">Dirección exacta de entrega</Label>
                      <Input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Calle, número, entre calles, apto..."
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <Button type="submit" size="sm" className="w-full h-9 rounded-xl font-bold gap-1.5 text-xs">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Guardar Mis Datos
                    </Button>
                  </form>
                )}

                {/* Discreet Merchant / Admin Access Toggle (solo cuando no hay sesión iniciada) */}
                {!user && (
                  <div className="pt-3 border-t border-border">
                    {!showMerchantAccess ? (
                      <button
                        type="button"
                        onClick={() => setShowMerchantAccess(true)}
                        className="text-[11px] text-muted-foreground hover:text-foreground underline w-full text-center"
                      >
                        ¿Eres dueño de tienda o administrador? Iniciar sesión de comercio
                      </button>
                    ) : (
                      <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-2.5">
                        <p className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-amber-600" />
                          Acceso para Propietarios de Tienda
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={isGoogleSigningIn}
                            className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9"
                            onClick={async () => {
                              try {
                                setIsGoogleSigningIn(true);
                                const res = await loginWithGoogle('owner');
                                if (res?.user) {
                                  const signedEmail = (res.user.email || '').toLowerCase().trim();
                                  toast.success(
                                    signedEmail === 'jopocmg9399@gmail.com'
                                      ? 'Sesión de Administrador de Plaza iniciada.'
                                      : 'Sesión iniciada correctamente.'
                                  );
                                  setOpen(false);
                                }
                              } finally {
                                setIsGoogleSigningIn(false);
                              }
                            }}
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            {isGoogleSigningIn ? 'Conectando...' : 'Entrar con Google'}
                          </Button>
                          <Link to="/Dashboard" onClick={() => setOpen(false)} className="w-full">
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full gap-2 text-xs font-bold h-9"
                            >
                              <LayoutDashboard className="w-3.5 h-3.5" />
                              Ir al Panel de Vendedores
                            </Button>
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
