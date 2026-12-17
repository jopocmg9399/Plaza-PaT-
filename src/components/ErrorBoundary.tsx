import { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, AlertTriangle, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  declare props: Props;
  declare state: State;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('🚨 Error capturado por ErrorBoundary de PaTí:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReload = () => {
    if (typeof (window as any).__patiCleanReload === 'function') {
      (window as any).__patiCleanReload();
    } else {
      window.location.reload();
    }
  };

  private handleGoHome = () => {
    window.location.href = '/';
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-screen w-full flex items-center justify-center bg-slate-950 text-slate-100 p-4 sm:p-6 font-sans">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-[2.5rem] p-6 sm:p-8 text-center shadow-2xl space-y-5">
            <div className="h-16 w-16 mx-auto rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 shadow-inner">
              <AlertTriangle className="h-8 w-8 animate-pulse" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
                ¡Oye asere, algo dio un fly!
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Tuvimos un contratiempo temporal cargando esta vista. No te preocupes, tus datos y pedidos siguen a salvo.
              </p>
            </div>

            {this.state.error && (
              <div className="p-3 bg-slate-950/80 rounded-2xl border border-slate-800 text-left overflow-x-auto max-h-32 text-[11px] font-mono text-rose-400">
                {this.state.error.message || String(this.state.error)}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <Button
                onClick={this.handleReload}
                className="h-11 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider gap-2 shadow-lg shadow-amber-500/20"
              >
                <RefreshCw className="h-4 w-4" />
                Recargar
              </Button>
              <Button
                onClick={this.handleGoHome}
                variant="outline"
                className="h-11 rounded-2xl border-slate-800 bg-slate-900/50 hover:bg-slate-800 text-white font-bold text-xs uppercase tracking-wider gap-2"
              >
                <Home className="h-4 w-4 text-slate-400" />
                Ir al Inicio
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
