import { Bell, Calendar, CheckCircle2, Clock, ExternalLink, MapPin, X } from "lucide-react";
import { useState } from "react";
import {
  connectGoogleCalendar,
  createGoogleCalendarEvent,
  getCachedCalendarAccessToken,
  getCalendarRemindersLabel,
  type CalendarEventDraft,
} from "../firebase";
import { formatDateYmdPtBr } from "../utils/deliverySchedule";

interface CalendarConfirmModalProps {
  isOpen: boolean;
  draft: CalendarEventDraft | null;
  windowLabel?: string;
  onClose: () => void;
  onScheduled?: (htmlLink?: string) => void;
}

/**
 * Explicit user confirmation dialog required before creating any Google Calendar event.
 */
export function CalendarConfirmModal({
  isOpen,
  draft,
  windowLabel,
  onClose,
  onScheduled,
}: CalendarConfirmModalProps) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!isOpen || !draft) return null;

  const hasToken = Boolean(getCachedCalendarAccessToken());

  const handleConfirm = async () => {
    setBusy(true);
    setErrorMsg("");

    try {
      let token = getCachedCalendarAccessToken();
      if (!token) {
        const authRes = await connectGoogleCalendar();
        token = authRes.accessToken;
      }

      const result = await createGoogleCalendarEvent(draft, token);
      if (result.needsReauth) {
        const retryAuth = await connectGoogleCalendar();
        const retryResult = await createGoogleCalendarEvent(
          draft,
          retryAuth.accessToken
        );
        if (!retryResult.ok) {
          setErrorMsg(
            retryResult.error || "Não foi possível salvar no Google Calendar."
          );
          setBusy(false);
          return;
        }
        setDone(true);
        setCreatedLink(retryResult.htmlLink ?? null);
        onScheduled?.(retryResult.htmlLink);
        setBusy(false);
        return;
      }

      if (!result.ok) {
        setErrorMsg(result.error || "Não foi possível salvar no Google Calendar.");
        setBusy(false);
        return;
      }

      setDone(true);
      setCreatedLink(result.htmlLink ?? null);
      onScheduled?.(result.htmlLink);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("popup-closed-by-user")) {
        setErrorMsg("Login cancelado. Toque novamente quando quiser agendar.");
      } else {
        setErrorMsg(
          "Não foi possível conectar ao Google Calendar agora. Permita pop-ups e tente novamente."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClose = () => {
    setDone(false);
    setCreatedLink(null);
    setErrorMsg("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#432724]/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirmar agendamento no Google Calendar"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-[440px] bg-white border-t sm:border border-[#E7DCD6] rounded-t-3xl sm:rounded-3xl shadow-neubas-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#FDFBF8] border-b border-[#E7DCD6] flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>Google Calendar</span>
            </p>
            <h3 className="font-display font-extrabold text-xl text-[#432724] mt-0.5">
              {done ? "Evento agendado!" : "Confirmar agendamento"}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar confirmação do calendário"
            className="w-10 h-10 rounded-xl bg-white border border-[#E7DCD6] text-[#432724] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-4">
          {done ? (
            <div className="space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-[#1E5631] text-white flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="font-display font-extrabold text-lg text-[#432724]">
                  Salvo no seu Google Calendar
                </p>
                <p className="text-xs sm:text-sm text-[#432724]/80">
                  O lembrete foi adicionado com aviso automático para{" "}
                  <strong>{formatDateYmdPtBr(draft.dateYmd)}</strong>.
                </p>
              </div>
              {createdLink && (
                <a
                  href={createdLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white font-display font-extrabold text-sm inline-flex items-center justify-center gap-2"
                >
                  <span>Abrir no Google Calendar</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="w-full min-h-[44px] rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] text-sm font-bold text-[#432724]"
              >
                Fechar
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs sm:text-sm text-[#432724]/85 leading-relaxed">
                Confirme abaixo para criar este evento na sua agenda principal do{" "}
                <strong>Google Calendar</strong>:
              </p>

              <div className="rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-4 space-y-2 text-xs sm:text-sm">
                <p className="font-display font-extrabold text-base text-[#432724]">
                  {draft.summary}
                </p>
                <div className="flex items-center gap-2 text-[#1E5631] font-bold">
                  <Calendar className="w-4 h-4 shrink-0" />
                  <span>{formatDateYmdPtBr(draft.dateYmd)}</span>
                </div>
                {windowLabel && (
                  <div className="flex items-center gap-2 text-[#432724]/85 font-medium">
                    <Clock className="w-4 h-4 text-[#B81D38] shrink-0" />
                    <span>{windowLabel}</span>
                  </div>
                )}
                {draft.location && (
                  <div className="flex items-start gap-2 text-[#432724]/80">
                    <MapPin className="w-4 h-4 text-[#B81D38] shrink-0 mt-0.5" />
                    <span>{draft.location}</span>
                  </div>
                )}
                <div className="flex items-start gap-2 text-[#1E5631] font-bold">
                  <Bell className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{getCalendarRemindersLabel(draft.dateYmd)}</span>
                </div>
                <p className="text-xs text-[#432724]/75 pt-1 border-t border-[#E7DCD6] whitespace-pre-line line-clamp-4">
                  {draft.description}
                </p>
              </div>

              {errorMsg && (
                <p className="text-xs font-bold text-[#B81D38] bg-[#FDF2F4] border border-[#B81D38]/30 rounded-xl px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirm()}
                  className="w-full min-h-[50px] px-4 rounded-xl bg-white hover:bg-[#F8FAFC] border-2 border-[#4285F4]/40 text-[#1F1F1F] shadow-neubas-sm active-press font-bold text-sm inline-flex items-center justify-center gap-2.5 disabled:opacity-60"
                >
                  <svg
                    viewBox="0 0 48 48"
                    className="w-5 h-5 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  <span>
                    {busy
                      ? "Salvando no Google Calendar..."
                      : hasToken
                        ? "Confirmar e agendar no Google Calendar"
                        : "Conectar Google e agendar no Calendar"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClose}
                  className="w-full min-h-[44px] rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] text-xs sm:text-sm font-bold text-[#432724]"
                >
                  Cancelar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
