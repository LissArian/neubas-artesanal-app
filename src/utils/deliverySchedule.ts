export interface DeliveryWindowOption {
  id: string;
  label: string;
  shortLabel: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  disabled?: boolean;
  helper?: string;
}

export const DECEMBER_LUNCH_MIN_ORDER = 50;
export const DELIVERY_ETA_LABEL = "40 min a 1h";

export type NewYearOrderPhase = "open" | "closed_pickup" | "normal";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getBrasiliaDateParts(now = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const get = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value || 0);
    const hour = get("hour");
    return {
      year: get("year"),
      month: get("month"),
      day: get("day"),
      hour: hour === 24 ? 0 : hour,
      minute: get("minute"),
    };
  } catch {
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
      hour: now.getHours(),
      minute: now.getMinutes(),
    };
  }
}

/**
 * Automatic Brasília-time (America/Sao_Paulo) Ano Novo schedule phases:
 * - "open": until 30/12/2026 at 08:00 BRT
 * - "closed_pickup": from 30/12/2026 08:00 BRT through 31/12/2026 23:59 BRT
 * - "normal": starting 01/01/2027 00:00 BRT (and any other non-Reveillon date)
 */
export function getNewYearOrderPhase(now = new Date()): NewYearOrderPhase {
  const { year, month, day, hour } = getBrasiliaDateParts(now);
  if (year === 2026 && month === 12) {
    if (day < 30 || (day === 30 && hour < 8)) {
      return "open";
    }
    if ((day === 30 && hour >= 8) || day === 31) {
      return "closed_pickup";
    }
  }
  return "normal";
}

export function getHomeAnnouncementBanner(now = new Date()): {
  phase: NewYearOrderPhase;
  text: string;
  compactText: string;
} {
  const phase = getNewYearOrderPhase(now);
  if (phase === "open") {
    return {
      phase,
      text: "✨ Encomendas de Ano Novo por agendamento até 30/12, às 8h da manhã. Retiradas dia 31/12, das 9h às 19h30, em Pinheiros - ES.",
      compactText: "Ano Novo por agendamento até 30/12 (8h) · Retiradas 31/12 (9h–19h30)",
    };
  }
  if (phase === "closed_pickup") {
    return {
      phase,
      text: "Encomendas de Ano Novo encerradas. Retiradas dia 31/12, das 9h às 19h30. Obrigada, Pinheiros! 💛",
      compactText: "Encomendas de Ano Novo encerradas · Retiradas 31/12 (9h–19h30)",
    };
  }
  return {
    phase,
    text: "Encomendas por agendamento pelo site, direct do Instagram ou WhatsApp · Retirada grátis em Pinheiros - ES ou entrega por R$ 5,00 em pedidos a partir de R$ 50,00.",
    compactText: "Encomendas por agendamento · Retirada grátis · Entrega R$ 5 (a partir de R$ 50)",
  };
}

export function getDeliveryScheduleSummaryText(
  pinheirosFeeLabel = "R$ 5,00",
  now = new Date()
): string {
  const phase = getNewYearOrderPhase(now);
  if (phase === "open") {
    return `Encomendas de Ano Novo por agendamento até 30/12, às 8h da manhã. Retiradas dia 31/12, das 9h às 19h30. Entrega em Pinheiros por ${pinheirosFeeLabel}, para pedidos a partir de R$ 50,00, à noite ou no fim de semana (40 min a 1h).`;
  }
  if (phase === "closed_pickup") {
    return `Encomendas de Ano Novo encerradas. Retiradas dia 31/12, das 9h às 19h30. Entrega em Pinheiros por ${pinheirosFeeLabel}, para pedidos a partir de R$ 50,00, à noite ou no fim de semana (40 min a 1h).`;
  }
  return `As encomendas são por agendamento pelo site, direct do Instagram ou WhatsApp. Retirada grátis em Pinheiros - ES (Seg–Sex após 18h, Sábado após 13h30 e Domingo o dia todo) ou entrega por ${pinheirosFeeLabel} em pedidos a partir de R$ 50,00, à noite ou no fim de semana (40 min a 1h).`;
}

export function toLocalDateYmd(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate()
  )}`;
}

export function parseLocalDateYmd(ymd?: string): Date | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function getTodayYmd(baseDate = new Date()): string {
  return toLocalDateYmd(baseDate);
}

export function getTomorrowYmd(baseDate = new Date()): string {
  const next = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + 1
  );
  return toLocalDateYmd(next);
}

export function addDaysYmd(baseDate: Date, days: number): string {
  const next = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + days
  );
  return toLocalDateYmd(next);
}

export function isFutureScheduledDate(ymd?: string, now = new Date()): boolean {
  if (!ymd) return false;
  return ymd > getTodayYmd(now);
}

export function isDecemberDate(ymd?: string): boolean {
  const dt = parseLocalDateYmd(ymd);
  if (!dt) return new Date().getMonth() === 11;
  return dt.getMonth() === 11;
}

export function getDayOfWeekFromYmd(ymd?: string): number {
  const dt = parseLocalDateYmd(ymd);
  return dt ? dt.getDay() : new Date().getDay();
}

export function formatDateYmdPtBr(ymd?: string): string {
  const dt = parseLocalDateYmd(ymd);
  if (!dt) return ymd || "";
  const weekday = dt.toLocaleDateString("pt-BR", { weekday: "short" });
  const cleanDay = weekday.replace(/\.$/, "");
  return `${cleanDay.charAt(0).toUpperCase()}${cleanDay.slice(1)}, ${pad2(
    dt.getDate()
  )}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
}

export function isChristmasSeasonActive(now = new Date()): boolean {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return m === 12 && d <= 25;
}

export function isBeforeChristmasDeadline(now = new Date()): boolean {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return m === 12 && d <= 23;
}

export function isChristmasTargetDate(ymd?: string): boolean {
  if (!ymd) return false;
  return ymd.endsWith("-12-24") || ymd.endsWith("-12-25");
}

export function isNewYearTargetDate(ymd?: string): boolean {
  if (!ymd) return false;
  return ymd.endsWith("-12-31");
}

/**
 * Real-world Neubas appointment-only delivery & pickup time windows:
 * - New Year's Eve (31/12): Special pickup from 9h to 19h30 in Pinheiros - ES.
 * - Weekdays (Mon–Fri): Night only (after 18h). No lunch or same-day delivery advertised.
 * - Saturday: After 13h30 (pickup or delivery, 40 min to 1h ETA).
 * - Sunday: All day (pickup or delivery, 40 min to 1h ETA).
 */
export function getAvailableTimeWindows(params: {
  dateYmd?: string;
  isPickup: boolean;
  subtotal: number;
}): DeliveryWindowOption[] {
  const { dateYmd, isPickup } = params;

  if (isNewYearTargetDate(dateYmd)) {
    const nyOptions: DeliveryWindowOption[] = [
      {
        id: "retirada_ano_novo",
        label: "Retirada de Ano Novo · Dia 31/12, das 9h às 19h30",
        shortLabel: "31/12 (9h às 19h30)",
        startHour: 9,
        startMinute: 0,
        durationMinutes: 60,
        helper: isPickup
          ? "Retirada grátis em Pinheiros - ES · Encomendas por agendamento"
          : `Retirada dia 31/12 (9h às 19h30) ou entrega agendada à noite (${DELIVERY_ETA_LABEL})`,
      },
    ];
    if (!isPickup) {
      nyOptions.push({
        id: "noite_semana",
        label: "À noite (após as 18h) · Entrega em Pinheiros (R$ 5,00)",
        shortLabel: "À noite (após 18h)",
        startHour: 18,
        startMinute: 15,
        durationMinutes: 60,
        helper: `Entrega agendada para pedidos a partir de R$ 50,00 · prazo de ${DELIVERY_ETA_LABEL}`,
      });
    }
    nyOptions.push({
      id: "combinar",
      label: "Combinar melhor horário no WhatsApp",
      shortLabel: "Combinar no WhatsApp",
      startHour: 10,
      startMinute: 0,
      durationMinutes: 60,
    });
    return nyOptions;
  }

  const dow = getDayOfWeekFromYmd(dateYmd); // 0 = Sun, 6 = Sat

  if (dow === 6) {
    return [
      {
        id: "sabado_tarde",
        label: "Sábado após as 13h30",
        shortLabel: "Sábado após 13h30",
        startHour: 13,
        startMinute: 30,
        durationMinutes: 60,
        helper: isPickup
          ? "Retirada grátis agendada no sábado à tarde/noite"
          : `Entrega agendada em Pinheiros · prazo estimado de ${DELIVERY_ETA_LABEL}`,
      },
      {
        id: "combinar",
        label: "Combinar melhor horário no WhatsApp",
        shortLabel: "Combinar no WhatsApp",
        startHour: 14,
        startMinute: 0,
        durationMinutes: 60,
      },
    ];
  }

  if (dow === 0) {
    return [
      {
        id: "domingo_dia",
        label: "Domingo · Manhã ou tarde (dia inteiro)",
        shortLabel: "Domingo (dia todo)",
        startHour: 10,
        startMinute: 0,
        durationMinutes: 60,
        helper: isPickup
          ? "Retirada grátis agendada no domingo"
          : `Entrega agendada em Pinheiros no fim de semana · prazo de ${DELIVERY_ETA_LABEL}`,
      },
      {
        id: "domingo_noite",
        label: "Domingo · Fim da tarde / noite (após 18h)",
        shortLabel: "Domingo após 18h",
        startHour: 18,
        startMinute: 0,
        durationMinutes: 60,
      },
      {
        id: "combinar",
        label: "Combinar melhor horário no WhatsApp",
        shortLabel: "Combinar no WhatsApp",
        startHour: 11,
        startMinute: 0,
        durationMinutes: 60,
      },
    ];
  }

  // Weekdays (Mon–Fri): Night only (appointment-based, no lunch slot)
  return [
    {
      id: "noite_semana",
      label: isPickup
        ? "À noite (após as 18h) · Retirada na loja"
        : "À noite (após as 18h) · Entrega (taxa R$ 5,00)",
      shortLabel: "À noite (após 18h)",
      startHour: 18,
      startMinute: 15,
      durationMinutes: 60,
      helper: isPickup
        ? "Retirada grátis agendada na loja durante a semana"
        : `Entrega agendada à noite (pedidos a partir de R$ 50,00) · prazo de ${DELIVERY_ETA_LABEL}`,
    },
    {
      id: "combinar",
      label: "Combinar melhor horário no WhatsApp",
      shortLabel: "Combinar no WhatsApp",
      startHour: 18,
      startMinute: 30,
      durationMinutes: 60,
    },
  ];
}

export const DELIVERY_TIME_WINDOWS: DeliveryWindowOption[] = [
  {
    id: "noite_semana",
    label: "À noite (após as 18h)",
    shortLabel: "Após as 18h",
    startHour: 18,
    startMinute: 15,
    durationMinutes: 60,
  },
  {
    id: "sabado_tarde",
    label: "Sábado após as 13h30",
    shortLabel: "Sábado após 13h30",
    startHour: 13,
    startMinute: 30,
    durationMinutes: 60,
  },
  {
    id: "domingo_dia",
    label: "Domingo · Manhã ou tarde (dia inteiro)",
    shortLabel: "Domingo (dia todo)",
    startHour: 10,
    startMinute: 0,
    durationMinutes: 60,
  },
  {
    id: "retirada_ano_novo",
    label: "Retirada de Ano Novo · Dia 31/12, das 9h às 19h30",
    shortLabel: "31/12 (9h às 19h30)",
    startHour: 9,
    startMinute: 0,
    durationMinutes: 60,
  },
  {
    id: "combinar",
    label: "Combinar melhor horário no WhatsApp",
    shortLabel: "Combinar no WhatsApp",
    startHour: 18,
    startMinute: 15,
    durationMinutes: 60,
  },
];

export interface QuickDatePreset {
  ymd: string;
  label: string;
  sublabel: string;
  isChristmas?: boolean;
  isNewYear?: boolean;
}

function getNextWeekendDateYmd(baseDate: Date, targetDow: 0 | 6): string {
  const diff = (targetDow - baseDate.getDay() + 7) % 7;
  return addDaysYmd(baseDate, diff === 0 ? 7 : diff);
}

export function getQuickScheduleDates(now = new Date()): QuickDatePreset[] {
  const presets: QuickDatePreset[] = [];
  const seen = new Set<string>();
  const pushUnique = (item: QuickDatePreset) => {
    if (seen.has(item.ymd)) return;
    seen.add(item.ymd);
    presets.push(item);
  };

  const nyPhase = getNewYearOrderPhase(now);
  if (nyPhase === "open") {
    pushUnique({
      ymd: "2026-12-31",
      label: "Ano Novo (31/12)",
      sublabel: "Retirada 9h às 19h30",
      isNewYear: true,
    });
  }

  const tomorrow = getTomorrowYmd(now);
  const inTwoDays = addDaysYmd(now, 2);
  const nextSat = getNextWeekendDateYmd(now, 6);
  const nextSun = getNextWeekendDateYmd(now, 0);

  // Appointment-only scheduling: start quick presets from tomorrow / scheduled future dates (never advertise same-day)
  pushUnique({
    ymd: tomorrow,
    label: "Amanhã",
    sublabel: formatDateYmdPtBr(tomorrow).split(", ")[1]?.slice(0, 5) || "",
  });

  if (nextSat !== tomorrow) {
    pushUnique({
      ymd: nextSat,
      label: "Próximo Sábado",
      sublabel: `${formatDateYmdPtBr(nextSat).split(", ")[1]?.slice(0, 5) || ""} · após 13h30`,
    });
  }

  if (nextSun !== tomorrow) {
    pushUnique({
      ymd: nextSun,
      label: "Próximo Domingo",
      sublabel: `${formatDateYmdPtBr(nextSun).split(", ")[1]?.slice(0, 5) || ""} · dia todo`,
    });
  }

  if (presets.length < 4) {
    pushUnique({
      ymd: inTwoDays,
      label: formatDateYmdPtBr(inTwoDays).split(", ")[0] || "Em 2 dias",
      sublabel: formatDateYmdPtBr(inTwoDays).split(", ")[1]?.slice(0, 5) || "",
    });
  }

  return presets.slice(0, 4);
}

export function getWindowMeta(windowLabel?: string): DeliveryWindowOption {
  if (!windowLabel) return DELIVERY_TIME_WINDOWS[0];
  const lower = windowLabel.toLowerCase();
  if (lower.includes("31/12") || lower.includes("ano novo") || lower.includes("9h")) {
    return DELIVERY_TIME_WINDOWS[3];
  }
  if (lower.includes("13h30") || lower.includes("sábado")) {
    return DELIVERY_TIME_WINDOWS[1];
  }
  if (lower.includes("domingo") && !lower.includes("18h")) {
    return DELIVERY_TIME_WINDOWS[2];
  }
  if (lower.includes("18h") || lower.includes("noite")) {
    return DELIVERY_TIME_WINDOWS[0];
  }
  return (
    DELIVERY_TIME_WINDOWS.find(
      (w) =>
        w.label === windowLabel ||
        w.id === windowLabel ||
        w.shortLabel === windowLabel
    ) ?? DELIVERY_TIME_WINDOWS[0]
  );
}
