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
export const DELIVERY_ETA_LABEL = "40 min a 1 hora";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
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

/**
 * Real-world Neubas delivery & pickup time windows:
 * - Weekdays (Mon–Fri): Night only (after 18h).
 *   Special December exception: Lunch pickup (11h30–12h45) ONLY for store pickup & orders >= R$ 50.
 * - Saturday: After 13h30 (pickup or delivery, 40 min to 1h ETA).
 * - Sunday: All day (pickup or delivery, 40 min to 1h ETA).
 */
export function getAvailableTimeWindows(params: {
  dateYmd?: string;
  isPickup: boolean;
  subtotal: number;
}): DeliveryWindowOption[] {
  const { dateYmd, isPickup, subtotal } = params;
  const dow = getDayOfWeekFromYmd(dateYmd); // 0 = Sun, 6 = Sat
  const inDecember = isDecemberDate(dateYmd);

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
          : `Entrega em Pinheiros · prazo estimado de ${DELIVERY_ETA_LABEL}`,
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
          ? "Retirada grátis disponível o dia inteiro no domingo"
          : `Entrega em Pinheiros o dia inteiro · prazo de ${DELIVERY_ETA_LABEL}`,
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

  // Weekdays (Mon–Fri)
  const options: DeliveryWindowOption[] = [
    {
      id: "noite_semana",
      label: isPickup
        ? "À noite (após as 18h) · Retirada na loja"
        : "À noite (após as 18h) · Entrega (taxa R$ 5)",
      shortLabel: "À noite (após 18h)",
      startHour: 18,
      startMinute: 15,
      durationMinutes: 60,
      helper: isPickup
        ? "Retirada grátis na loja durante a semana"
        : `Entregas durante a semana somente à noite · prazo de ${DELIVERY_ETA_LABEL}`,
    },
  ];

  // Special December lunch pickup rule: ONLY for pickup AND orders >= R$ 50
  if (inDecember && isPickup) {
    const eligible = subtotal >= DECEMBER_LUNCH_MIN_ORDER;
    options.push({
      id: "almoco_dezembro",
      label: "Almoço (11h30 às 12h45) · Especial Dezembro",
      shortLabel: "Almoço Dez (11h30–12h45)",
      startHour: 11,
      startMinute: 30,
      durationMinutes: 75,
      disabled: !eligible,
      helper: eligible
        ? "Retirada grátis liberada para pedidos a partir de R$ 50 em dezembro"
        : "Disponível apenas para retirada em dezembro em compras a partir de R$ 50,00",
    });
  }

  options.push({
    id: "combinar",
    label: "Combinar melhor horário no WhatsApp",
    shortLabel: "Combinar no WhatsApp",
    startHour: 18,
    startMinute: 30,
    durationMinutes: 60,
  });

  return options;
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
    id: "almoco_dezembro",
    label: "Almoço (11h30 às 12h45) · Especial Dezembro",
    shortLabel: "Almoço Dez (11h30–12h45)",
    startHour: 11,
    startMinute: 30,
    durationMinutes: 75,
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
}

function getNextWeekendDateYmd(baseDate: Date, targetDow: 0 | 6): string {
  const diff = (targetDow - baseDate.getDay() + 7) % 7;
  return addDaysYmd(baseDate, diff === 0 ? 0 : diff);
}

export function getQuickScheduleDates(now = new Date()): QuickDatePreset[] {
  const presets: QuickDatePreset[] = [];
  const seen = new Set<string>();
  const pushUnique = (item: QuickDatePreset) => {
    if (seen.has(item.ymd)) return;
    seen.add(item.ymd);
    presets.push(item);
  };

  const today = getTodayYmd(now);
  const tomorrow = getTomorrowYmd(now);
  const nextSat = getNextWeekendDateYmd(now, 6);
  const nextSun = getNextWeekendDateYmd(now, 0);

  pushUnique({
    ymd: today,
    label: "Hoje",
    sublabel: formatDateYmdPtBr(today).split(", ")[1]?.slice(0, 5) || "",
  });

  pushUnique({
    ymd: tomorrow,
    label: "Amanhã",
    sublabel: formatDateYmdPtBr(tomorrow).split(", ")[1]?.slice(0, 5) || "",
  });

  if (nextSat !== today && nextSat !== tomorrow) {
    pushUnique({
      ymd: nextSat,
      label: "Sábado",
      sublabel: `${formatDateYmdPtBr(nextSat).split(", ")[1]?.slice(0, 5) || ""} · após 13h30`,
    });
  } else if (nextSun !== today && nextSun !== tomorrow) {
    pushUnique({
      ymd: nextSun,
      label: "Domingo",
      sublabel: `${formatDateYmdPtBr(nextSun).split(", ")[1]?.slice(0, 5) || ""} · dia todo`,
    });
  }

  if (isBeforeChristmasDeadline(now)) {
    const year = now.getFullYear();
    const dec24 = `${year}-12-24`;
    const dec25 = `${year}-12-25`;
    pushUnique({
      ymd: dec24,
      label: "Véspera de Natal",
      sublabel: "24/12",
      isChristmas: true,
    });
    if (presets.length < 4) {
      pushUnique({
        ymd: dec25,
        label: "Natal",
        sublabel: "25/12",
        isChristmas: true,
      });
    }
  }

  return presets.slice(0, 4);
}

export function getWindowMeta(windowLabel?: string): DeliveryWindowOption {
  if (!windowLabel) return DELIVERY_TIME_WINDOWS[0];
  const lower = windowLabel.toLowerCase();
  if (lower.includes("almoço") || lower.includes("11h30")) {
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
