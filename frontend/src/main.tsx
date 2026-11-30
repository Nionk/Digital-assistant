import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import { ApiError } from "@/api/client";
import { AppErrorBoundary } from "@/components/ui/error-boundary";
import App from "./App";
import "./index.css";

const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 409, 422]);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (error instanceof ApiError && NON_RETRYABLE_STATUSES.has(error.status)) {
          return false;
        }
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
          <Toaster
            position="bottom-left"
            toastOptions={{
              style: {
                background: "var(--glass-popover)",
                color: "var(--ink-primary)",
                border: "1px solid var(--border-control)",
                borderRadius: "10px",
                fontSize: "12px",
                fontFamily: '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif',
                boxShadow: "var(--shadow-popover)",
                backdropFilter: "blur(14px)",
              },
              classNames: {
                toast: "select-none",
              },
            }}
          />
        </BrowserRouter>
      </QueryClientProvider>
    </AppErrorBoundary>
  </React.StrictMode>
);
