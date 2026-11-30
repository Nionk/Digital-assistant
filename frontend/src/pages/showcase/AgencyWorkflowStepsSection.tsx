/**
 * Открытая редакционная секция сопровождения агентства в стиле «Травертин и Кортен»
 * (без внешней тяжёлой коробки, с моноширинными индексами 01–04).
 */
export function AgencyWorkflowStepsSection() {
  const pillars = [
    {
      step: "01",
      title: "Партнёрские условия",
      description:
        "Согласовываем формат, условия и программу участия с организаторами. Фиксируем раннее бронирование и партнёрские преференции.",
    },
    {
      step: "02",
      title: "Выход на ЛПР",
      description:
        "Определяем целевые компании среди участников форума, помогаем выйти на ключевых игроков и готовим график личных встреч.",
    },
    {
      step: "03",
      title: "Подготовка спикера",
      description:
        "Подбираем целевую сессию, прорабатываем тему, ключевые смыслы и структуру презентации, готовим к вопросам зала.",
    },
    {
      step: "04",
      title: "Вовлечение на стенде",
      description:
        "Создаём деловые механики и интерактивы для стенда или переговорной зоны, формирующие повод для контакта.",
    },
  ];

  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-6">
      <div
        className="border-t pt-8"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex items-center gap-2.5 text-xs">
          <span
            aria-hidden="true"
            className="inline-block h-[1.5px] w-4 shrink-0"
            style={{ backgroundColor: "var(--accent)" }}
          />
          <span
            className="font-mono uppercase tracking-[0.12em] text-xs"
            style={{ color: "var(--ink-muted)" }}
          >
            Сопровождение агентства
          </span>
        </div>

        <h2
          className="mt-2 font-serif text-xl font-semibold"
          style={{ color: "var(--ink-primary)" }}
        >
          Как мы сопровождаем участие
        </h2>

        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {pillars.map((item) => (
            <div key={item.step} className="space-y-1.5">
              <div
                className="font-mono font-medium tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                {item.step}
              </div>
              <h3
                className="text-sm font-semibold leading-snug"
                style={{ color: "var(--ink-primary)" }}
              >
                {item.title}
              </h3>
              <p
                className="leading-relaxed"
                style={{ color: "var(--ink-secondary)" }}
              >
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
