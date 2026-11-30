import * as React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

/**
 * Корневой предохранитель рендеринга SPA в визуальном стиле платформы.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || "Непредвиденная ошибка интерфейса",
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("AppErrorBoundary caught error:", error, info);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        data-theme="light"
        className="min-h-screen flex items-center justify-center p-4"
        style={{
          backgroundColor: "var(--bg-canvas)",
          color: "var(--ink-primary)",
        }}
      >
        <div className="ex-sheet w-full max-w-md p-6">
          <div
            className="flex items-center gap-3 border-b pb-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px]"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              <AlertTriangle className="h-4 w-4" strokeWidth={1.85} />
            </div>
            <div>
              <h1 className="text-sm font-semibold">
                Ошибка отображения интерфейса
              </h1>
              <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                Работа модуля приостановлена для защиты данных
              </p>
            </div>
          </div>

          <p
            className="mt-4 rounded-[6px] border p-3 text-xs break-words"
            style={{
              backgroundColor: "var(--bg-hover)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-secondary)",
            }}
          >
            {this.state.errorMessage}
          </p>

          <button
            type="button"
            onClick={this.handleReload}
            className="ex-btn-cta ex-focus-ring mt-5 w-full h-9 inline-flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Обновить страницу</span>
          </button>
        </div>
      </div>
    );
  }
}
