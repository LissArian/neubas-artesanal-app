import {
  Calendar,
  Clock,
  Gift,
  MapPin,
  MessageCircle,
  Navigation,
} from "lucide-react";
import { useState } from "react";
import { buildWhatsAppUrl } from "../config/neubasConfig";
import type { InPersonEvent } from "../types/neubas";
import {
  buildGoogleMapsDirectionsUrl,
  EventLocationMap,
} from "./NeubasEventMap";

interface OndeEstamosSectionProps {
  events: InPersonEvent[];
}

export function OndeEstamosSection({ events }: OndeEstamosSectionProps) {
  const activeEvents = events.filter((ev) => ev.active);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => activeEvents[0]?.id ?? null
  );

  if (activeEvents.length === 0) return null;

  const activeSelection =
    activeEvents.find((ev) => ev.id === selectedId)?.id ?? activeEvents[0].id;

  return (
    <section
      id="onde-vamos-estar"
      aria-label="Onde estaremos na próxima vez"
      className="rounded-3xl border border-[#1E5631]/25 bg-[#F2F8F4] p-4 sm:p-6 shadow-neubas-sm space-y-5"
    >
      <div className="space-y-1.5">
        <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
          <MapPin className="w-4 h-4 shrink-0" />
          <span>Venha nos encontrar pessoalmente · Pinheiros - ES &amp; feiras</span>
        </p>
        <h2 className="font-display font-extrabold text-2xl sm:text-[28px] leading-tight text-[#432724]">
          Onde estaremos na próxima vez
        </h2>
        <p className="text-xs sm:text-sm text-[#432724]/80 leading-relaxed max-w-2xl">
          Passe na nossa banca para escolher cookies quentinhos na hora, garantir doces frescos e participar dos nossos sorteios presenciais.
        </p>
      </div>

      {/* Desktop split layout: Cards left, Interactive Google Map right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-6 space-y-3">
          {activeEvents.map((ev) => {
            const isSelected = ev.id === activeSelection;
            const mapsUrl = buildGoogleMapsDirectionsUrl(ev);

            return (
              <article
                key={ev.id}
                onClick={() => setSelectedId(ev.id)}
                className={`rounded-2xl border-2 bg-white p-4 shadow-neubas-sm transition-colors cursor-pointer space-y-3 ${
                  isSelected
                    ? "border-[#1E5631]"
                    : "border-[#E7DCD6] hover:border-[#1E5631]/45"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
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
                      {ev.address
                        ? ev.address
                        : ev.location
                          ? `${ev.location} · ${ev.city}`
                          : ev.city}
                    </span>
                  </div>

                  {ev.giveawayNote && (
                    <div className="rounded-xl border border-[#C89B3C]/45 bg-[#FDF8EC] px-3 py-2 flex items-start gap-2 text-xs font-bold text-[#6E4B0C]">
                      <Gift className="w-4 h-4 text-[#C89B3C] shrink-0 mt-0.5" />
                      <span>{ev.giveawayNote}</span>
                    </div>
                  )}

                  {ev.note && (
                    <p className="text-xs text-[#432724]/75 leading-relaxed">
                      {ev.note}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active-press transition-colors"
                  >
                    <Navigation className="w-4 h-4 shrink-0" />
                    <span>Como chegar</span>
                  </a>

                  <a
                    href={buildWhatsAppUrl(
                      `Olá Neubas! Vi no app que vocês estarão em "${ev.title}" (${ev.dateLabel}) e queria mais informações.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#FDFBF8] hover:bg-[#F2F8F4] border border-[#1E5631]/30 text-xs font-extrabold text-[#1E5631] inline-flex items-center justify-center gap-1.5 active-press transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Falar no WhatsApp</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>

        <div className="lg:col-span-6 lg:sticky lg:top-28">
          <EventLocationMap
            events={activeEvents}
            selectedEventId={activeSelection}
            onSelectEvent={setSelectedId}
          />
        </div>
      </div>
    </section>
  );
}
