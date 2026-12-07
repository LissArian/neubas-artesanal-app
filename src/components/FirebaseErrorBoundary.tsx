import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  isPermissionError: boolean;
}

export class FirebaseErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, isPermissionError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    let isPermissionError = false;
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (
        typeof parsed?.error === "string" &&
        parsed.error.toLowerCase().includes("permission")
      ) {
        isPermissionError = true;
      }
    } catch {
      if (error.message.toLowerCase().includes("permission")) {
        isPermissionError = true;
      }
    }
    return { hasError: true, isPermissionError };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Erro capturado na interface Neubas:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-full bg-[#FDFBF8] flex items-center justify-center p-5">
          <div className="max-w-md w-full rounded-3xl border border-[#E7DCD6] bg-white p-6 shadow-neubas text-center space-y-4">
            <h1 className="font-display font-extrabold text-2xl text-[#432724]">
              {this.state.isPermissionError
                ? "Acesso não autorizado"
                : "Ops! Algo saiu do forno antes da hora"}
            </h1>
            <p className="text-sm text-[#432724]/80 leading-relaxed">
              {this.state.isPermissionError
                ? "Você precisa entrar com uma conta autorizada para concluir esta ação."
                : "Encontramos uma instabilidade temporária ao carregar os dados. Toque abaixo para recarregar o aplicativo."}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, isPermissionError: false });
                window.location.reload();
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white font-display font-extrabold text-sm shadow-neubas-sm active-press"
            >
              Recarregar Neubas
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
