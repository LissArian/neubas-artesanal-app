import { Calendar, Clock, MapPin, MessageCircle } from "lucide-react";
import { buildWhatsAppUrl } from "../config/neubasConfig";
import type { InPersonEvent } from "../types/neubas";

interface OndeEstamosSectionProps {
  events: InPersonEvent[];
}

export function OndeEstamosSection({ events }: OndeEstamosSectionProps) {
  const activeEvents = events.filter((ev) => ev.active);
  if (activeEvents.length === 0) return null;

  return (
    <section
      id="onde-vamos-estar"
      aria-label="Onde vamos estar presencialmente"
      className="rounded-3xl border border-[#1E5631]/25 bg-[#F2F8F4] p-4 sm:p-6 shadow-neubas-sm space-y-4"
    >
      <div className="space-y-1">
        <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
          <Calendar className="w-4 h-4" />
          <span>Agenda presencial · Balneário, feiras e eventos</span>
        </p>
        <h2 className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight text-[#432724]">
          Onde vamos estar
        </h2>
        <p className="text-xs sm:text-sm text-[#432724]/80 leading-relaxed">
          Confira os próximos dias e lugares onde você pode encontrar a Neubas pessoalmente para comprar na hora.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {activeEvents.map((ev) => (
          <article
            key={ev.id}
            className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-extrabold">
                <span className="inline-flex items-center gap-1 text-[#B81D38]">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>{ev.dateLabel}</span>
                </span>
                {ev.timeLabel && (
                  <span className="inline-flex items-center gap-1 text-[#1E5631]">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{ev.timeLabel}</span>
                  </span>
                )}
              </div>

              <h3 className="font-display font-extrabold text-lg text-[#432724] leading-snug">
                {ev.title}
              </h3>

              <div className="flex items-start gap-1.5 text-xs sm:text-sm text-[#432724]/85 font-semibold">
                <MapPin className="w-4 h-4 text-[#B81D38] shrink-0 mt-0.5" />
                <span>
                  {ev.location ? `${ev.location} · ${ev.city}` : ev.city}
                </span>
              </div>

              {ev.note && (
                <p className="text-xs text-[#432724]/75 leading-relaxed">
                  {ev.note}
                </p>
              )}
            </div>

            <a
              href={buildWhatsAppUrl(
                `Olá Neubas! Vi no app que vocês estarão em "${ev.title}" (${ev.dateLabel}) e queria mais informações.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3.5 rounded-xl bg-[#FDFBF8] hover:bg-[#F2F8F4] border border-[#1E5631]/30 text-xs font-extrabold text-[#1E5631] inline-flex items-center justify-center gap-1.5 active-press transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Falar no WhatsApp</span>
            </a>
          </article>
        ))}
      </div>
    </section>
  );
}
