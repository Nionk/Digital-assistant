import * as React from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2, Lock, Mail, AlertCircle } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { useLoginMutation } from "@/api/queries";
import { useAuthStore } from "@/store/useAuthStore";
import { useThemeStore } from "@/store/useThemeStore";
import logoImage from "@/assets/images/logo.png";

interface LocationState {
  from?: {
    pathname?: string;
    search?: string;
  };
}

function getSafeRedirectTarget(state: LocationState | null): string {
  const pathname = state?.from?.pathname;
  if (!pathname || !pathname.startsWith("/admin")) {
    return "/admin";
  }
  return `${pathname}${state?.from?.search || ""}`;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const theme = useThemeStore((s) => s.theme);
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);

  const loginMutation = useLoginMutation();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const redirectTarget = getSafeRedirectTarget(
    (location.state as LocationState | null) ?? null
  );

  if (accessToken && user) {
    return <Navigate to={redirectTarget} replace />;
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setFormError("Введите корпоративный email менеджера.");
      return;
    }
    if (!password) {
      setFormError("Введите пароль для входа.");
      return;
    }

    try {
      const tokenOut = await loginMutation.mutateAsync({
        email: normalizedEmail,
        password,
      });

      queryClient.clear();
      setSession(tokenOut);
      toast.success(`Добро пожаловать, ${tokenOut.user.full_name}`);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401 || err.status === 403) {
          setFormError("Неверный email или пароль. Проверьте учётные данные.");
          return;
        }
        setFormError(err.message);
        return;
      }
      setFormError("Не удалось выполнить вход. Проверьте подключение к серверу.");
    }
  };

  return (
    <div
      data-theme={theme}
      className="min-h-screen flex flex-col items-center justify-center px-4 py-8"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--ink-primary)",
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="ex-sheet w-full max-w-[400px] overflow-hidden"
      >
        <div
          className="border-b px-6 py-5"
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-hover)",
          }}
        >
          <img
            src={logoImage}
            alt="EXEDRA"
            className="ex-logo-mark h-7 w-auto object-contain"
          />
          <div className="mt-4 flex items-center gap-2 text-xs">
            <span
              aria-hidden="true"
              className="inline-block h-[1.5px] w-4 shrink-0"
              style={{ backgroundColor: "var(--accent)" }}
            />
            <span
              className="font-mono uppercase tracking-[0.12em] text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              Кабинет куратора
            </span>
          </div>
          <h1
            className="mt-1.5 text-lg font-semibold tracking-tight"
            style={{ color: "var(--ink-primary)" }}
          >
            Вход в кабинет
          </h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6" noValidate>
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[6px] border px-3 py-2.5 text-xs"
              style={{
                borderColor: "var(--dot-danger)",
                backgroundColor: "var(--bg-hover)",
                color: "var(--dot-danger)",
              }}
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-xs font-medium"
              style={{ color: "var(--ink-secondary)" }}
            >
              Корпоративный email
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--ink-muted)" }}
                strokeWidth={1.75}
              />
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@exedra.ru"
                disabled={loginMutation.isPending}
                className="ex-input h-10 w-full pl-9 pr-3 text-sm disabled:opacity-50"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-xs font-medium"
              style={{ color: "var(--ink-secondary)" }}
            >
              Пароль
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--ink-muted)" }}
                strokeWidth={1.75}
              />
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Введите пароль"
                disabled={loginMutation.isPending}
                className="ex-input h-10 w-full pl-9 pr-10 text-sm disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="ex-focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 transition-colors cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
                aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={loginMutation.isPending}
              className="ex-btn-cta ex-focus-ring inline-flex h-10 w-full items-center justify-center gap-2 px-4 text-sm font-semibold cursor-pointer disabled:opacity-45"
            >
              {loginMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Выполняется вход…</span>
                </>
              ) : (
                <span>Войти в систему</span>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
