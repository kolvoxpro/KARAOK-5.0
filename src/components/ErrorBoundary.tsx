import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, AlertTriangle, Home, Tv, Smartphone } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    try {
      window.location.reload();
    } catch {}
  };

  handleNavigate = (mode: string) => {
    try {
      const url = new URL(window.location.href);
      if (mode === 'public_tv') {
        url.searchParams.set('mode', 'public');
        url.searchParams.set('tv', '1');
      } else if (mode) {
        url.searchParams.set('mode', mode);
      } else {
        url.searchParams.delete('mode');
        url.searchParams.delete('tv');
      }
      window.location.href = url.toString();
    } catch {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-neutral-950 text-neutral-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h2 className="text-xl font-bold font-display text-white">
                KARAOKÊ 5.0
              </h2>
              <p className="text-xs text-neutral-400">
                Ocorreu uma oscilação na renderização. Escolha uma das opções abaixo para continuar:
              </p>
            </div>

            {this.state.error && (
              <div className="p-3 bg-neutral-950/80 border border-neutral-800 rounded-xl text-left">
                <div className="text-[10px] uppercase font-mono text-neutral-500 font-bold mb-1">
                  Detalhes do Sistema:
                </div>
                <div className="text-xs font-mono text-rose-300 break-words">
                  {this.state.error.message || String(this.state.error)}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => this.handleNavigate('operator')}
                className="py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>Painel Operador</span>
              </button>

              <button
                type="button"
                onClick={() => this.handleNavigate('mobile')}
                className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                <span>Modo Convidado</span>
              </button>

              <button
                type="button"
                onClick={() => this.handleNavigate('public_tv')}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Tv className="w-4 h-4" />
                <span>Telão da TV</span>
              </button>

              <button
                type="button"
                onClick={this.handleReset}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Recarregar</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
