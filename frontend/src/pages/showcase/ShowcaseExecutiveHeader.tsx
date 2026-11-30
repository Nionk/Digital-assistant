import * as React from "react";
import { Check, Copy, Mail } from "lucide-react";
import type { ShowcaseViewOut } from "@/api/types";
import { StatusDot } from "@/components/ui/status-dot";
import { copyTextToClipboard } from "@/lib/clipboard";
import { formatRub, pluralizeRu } from "@/lib/formatters";
import logoImage from "@/assets/images/logo.png";

interface ShowcaseExecutiveHeaderProps {
  showcase: ShowcaseViewOut;
}

export function ShowcaseExecutiveHeader({
  showcase,
}: ShowcaseExecutiveHeaderProps) {
  const [emailCopied, setEmailCopied] = React.useState(false);
  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyManagerEmail = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!showcase.manager_email) return;
    const ok = await copyTextToClipboard(showcase.manager_email, {
      successMessage: "Email куратора скопирован в буфер обмена",
    });
    if (!ok) return;
    setEmailCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setEmailCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const approvedItems = showcase.items.filter(
    (i) => i.client_reaction === "interested"
  );
  const approvedCount = approvedItems.length;
  const approvedTotalPrice = approvedItems.reduce(
    (acc, item) => acc + (item.price ?? 0),
    0
  );

  // Определяем год плана по ближайшему событию в подборке
  const planYear = React.useMemo(() => {
    const firstIso = showcase.items[0]?.start_date;
    if (firstIso && /^\d{4}/.test(firstIso)) {
      return firstIso.slice(0, 4);
    }
    return String(new Date().getFullYear());
  }, [showcase.items]);

  const rawName = showcase.manager_full_name || "Персональный куратор";
  const parenIndex = rawName.indexOf("(");
  const cleanName = (
    parenIndex !== -1 ? rawName.slice(0, parenIndex) : rawName
  ).trim();
  const initials =
    cleanName
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase() || "")
      .join("") || "ПК";

  const eventsWord = pluralizeRu(showcase.total_events_count, [
    "площадка",
    "площадки",
    "площадок",
  ]);

  return (
    <>
      {/* Единственный sticky-слой матового стекла на витрине */}
      <header
        className="ex-glass-bar sticky top-0 z-30 border-b"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center shrink-0">
            <img
              src={logoImage}
              alt="EXEDRA"
              className="ex-logo-mark h-7 sm:h-[30px] w-auto object-contain"
            />
          </div>

          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-xs font-semibold tabular-nums"
              style={{
                backgroundColor: "var(--bg-well)",
                color: "var(--ink-primary)",
              }}
            >
              {initials}
              <span
                className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full"
                style={{
                  backgroundColor: "var(--dot-success)",
                  boxShadow: "0 0 0 2px var(--bg-surface)",
                }}
                title="Куратор на связи"
              />
            </div>

            <div className="min-w-0 leading-tight">
              <div
                className="truncate text-xs font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                {cleanName}
              </div>

              {showcase.manager_email ? (
                <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
                  <a
                    href={`mailto:${showcase.manager_email}`}
                    title={`Написать куратору на ${showcase.manager_email}`}
                    className="hidden sm:inline-flex items-center gap-1 truncate text-xs transition-colors hover:underline underline-offset-2"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <span className="truncate">{showcase.manager_email}</span>
                  </a>
                  <a
                    href={`mailto:${showcase.manager_email}`}
                    title={`Написать куратору на ${showcase.manager_email}`}
                    className="inline-flex sm:hidden items-center gap-1 text-xs"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <Mail className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    <span>Куратор</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyManagerEmail}
                    title="Скопировать email куратора"
                    aria-label="Скопировать email куратора"
                    className="ex-focus-ring inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] transition-colors cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {emailCopied ? (
                      <Check
                        className="h-3 w-3"
                        style={{ color: "var(--dot-success)" }}
                        strokeWidth={2.25}
                      />
                    ) : (
                      <Copy className="h-3 w-3" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
              ) : (
                <div
                  className="mt-0.5 truncate text-xs"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Персональный куратор
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Редакционный Hero + Сводный бюджет (на < 1024px правая карточка чисто переезжает вниз) */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-9 pb-5 sm:pb-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6 items-stretch">
          {/* Левая редакционная колонка */}
          <div className="flex flex-col justify-center min-w-0 lg:col-span-7">
            <div className="flex items-center gap-2.5 text-xs">
              <span
                aria-hidden="true"
                className="inline-block h-[1.5px] w-5 shrink-0"
                style={{ backgroundColor: "var(--accent)" }}
              />
              <span
                className="font-mono uppercase tracking-[0.12em] text-xs"
                style={{ color: "var(--ink-muted)" }}
              >
                Персональный план · {planYear}
              </span>
            </div>

            <h1
              className="mt-2.5 sm:mt-3 font-serif text-[23px] sm:text-[32px] lg:text-[34px] font-semibold leading-[1.16] tracking-tight"
              style={{ color: "var(--ink-primary)" }}
            >
              Участие в профильных событиях для {showcase.company_name}
            </h1>

            {showcase.pitch_text && (
              <p
                className="mt-4 border-l-2 pl-4 whitespace-pre-line text-sm leading-relaxed"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                {showcase.pitch_text}
              </p>
            )}
          </div>

          {/* Правая сводная карточка бюджета */}
          <div className="ex-sheet p-5 flex flex-col justify-between gap-4 min-w-0 lg:col-span-5">
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <span
                className="text-xs font-medium tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                Сводный бюджет · {showcase.total_events_count} {eventsWord}
              </span>
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums shrink-0"
                style={{ color: "var(--ink-primary)" }}
              >
                <StatusDot
                  tone={approvedCount > 0 ? "success" : "neutral"}
                />
                <span>В плане: {approvedCount}</span>
              </span>
            </div>

            <div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                Организационные взносы
              </div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums whitespace-nowrap">
                <span
                  className="text-2xl sm:text-3xl font-bold tracking-tight"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {formatRub(showcase.total_price)}
                </span>
                {showcase.total_price > 0 && (
                  <span
                    className="text-xs"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    с НДС
                  </span>
                )}
              </div>

              {approvedCount > 0 && (
                <div
                  className="mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-xs tabular-nums"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <span
                    className="inline-flex items-center gap-1.5"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    <StatusDot tone="success" />
                    <span>Подтверждено в плане</span>
                  </span>
                  <strong
                    className="shrink-0 font-semibold"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {formatRub(approvedTotalPrice)}
                  </strong>
                </div>
              )}
            </div>

            <div
              className="border-t pt-3 flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <p
                className="text-xs leading-relaxed"
                style={{ color: "var(--ink-muted)" }}
              >
                Официальные взносы организаторов. Опции сопровождения спикера и
                стенда отмечаются на карточках ниже.
              </p>

              {showcase.items.length > 0 && (
                <a
                  href="#showcase-events"
                  onClick={(e) => {
                    e.preventDefault();
                    document
                      .getElementById("showcase-events")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="ex-action-soft ex-focus-ring inline-flex shrink-0 items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap tabular-nums"
                >
                  <span>К событиям ({showcase.items.length})</span>
                  <span className="ex-arrow">↓</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
