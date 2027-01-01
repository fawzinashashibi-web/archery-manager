"use client";

import { useMemo, useState } from "react";
import type { OrganizationActivity } from "@/lib/v2/organizations/activity-service";

interface OrganizationCalendarProps {
  activities: OrganizationActivity[];
  initialMonth: string;
}

const weekdayLabels = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const activityLabels = {
  organization_training: "Entraînement",
  competition: "Compétition",
  event: "Événement",
} as const;

function dateKey(value: string): string {
  return value.replace(" ", "T").slice(0, 10);
}

function localTime(value: string): string {
  return value.replace(" ", "T").slice(11, 16);
}

function monthLabel(value: string): string {
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(value + "-01T00:00:00Z"));
}

export function OrganizationCalendar({ activities, initialMonth }: OrganizationCalendarProps) {
  const [month, setMonth] = useState(initialMonth);
  const [selectedDate, setSelectedDate] = useState(() => {
    const firstActivity = activities.find((activity) => dateKey(activity.startsAt).startsWith(initialMonth));
    return firstActivity ? dateKey(firstActivity.startsAt) : initialMonth + "-01";
  });

  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, OrganizationActivity[]>();
    for (const activity of activities) {
      const key = dateKey(activity.startsAt);
      grouped.set(key, [...(grouped.get(key) ?? []), activity]);
    }
    for (const events of grouped.values()) {
      events.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    }
    return grouped;
  }, [activities]);

  const days = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    const firstDay = new Date(Date.UTC(year, monthNumber - 1, 1));
    const offset = (firstDay.getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    return [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: count }, (_, index) => {
        const day = String(index + 1).padStart(2, "0");
        return month + "-" + day;
      }),
    ];
  }, [month]);

  const selectedActivities = eventsByDate.get(selectedDate) ?? [];

  function changeMonth(delta: number) {
    const [year, monthNumber] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
    const nextMonth = next.getUTCFullYear() + "-" + String(next.getUTCMonth() + 1).padStart(2, "0");
    setMonth(nextMonth);
    const firstEvent = activities.find((activity) => dateKey(activity.startsAt).startsWith(nextMonth));
    setSelectedDate(firstEvent ? dateKey(firstEvent.startsAt) : nextMonth + "-01");
  }

  return (
    <section className="v2-org-card v2-organization-calendar" aria-label="Calendrier mensuel des activités">
      <div className="v2-calendar-heading">
        <div>
          <p className="v2-eyebrow">VUE MENSUELLE</p>
          <h2>{monthLabel(month)}</h2>
        </div>
        <div className="v2-calendar-navigation">
          <button type="button" onClick={() => changeMonth(-1)} aria-label="Mois précédent">←</button>
          <button type="button" onClick={() => {
            const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).formatToParts(new Date());
            const todayMonth = parts.find((part) => part.type === "year")!.value + "-" + parts.find((part) => part.type === "month")!.value;
            setMonth(todayMonth);
            const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
            setSelectedDate(today);
          }}>Aujourd’hui</button>
          <button type="button" onClick={() => changeMonth(1)} aria-label="Mois suivant">→</button>
        </div>
      </div>
      <div className="v2-calendar-grid" role="grid" aria-label={monthLabel(month)}>
        {weekdayLabels.map((day) => <span className="v2-calendar-weekday" key={day}>{day}</span>)}
        {days.map((day, index) => {
          if (!day) return <span className="v2-calendar-empty" key={"empty-" + index} aria-hidden="true" />;
          const events = eventsByDate.get(day) ?? [];
          const active = day === selectedDate;
          return (
            <button
              type="button"
              role="gridcell"
              aria-selected={active}
              aria-label={day + (events.length ? ", " + events.length + " activité(s)" : "")}
              className={"v2-calendar-day" + (active ? " is-selected" : "") + (events.length ? " has-events" : "")}
              key={day}
              onClick={() => setSelectedDate(day)}
            >
              <span>{Number(day.slice(-2))}</span>
              {events.length ? <small>{events.length} activité{events.length > 1 ? "s" : ""}</small> : null}
            </button>
          );
        })}
      </div>
      <div className="v2-calendar-day-details" aria-live="polite">
        <h3>{new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeZone: "UTC" }).format(new Date(selectedDate + "T00:00:00Z"))}</h3>
        {selectedActivities.length === 0 ? <p>Aucune activité prévue ce jour.</p> : selectedActivities.map((activity) => (
          <article className="v2-calendar-event" key={activity.activityId}>
            <div className="v2-org-card-top">
              <div>
                <p className="v2-eyebrow">{activityLabels[activity.activityType]}</p>
                <h4>{activity.title}</h4>
                <p>{localTime(activity.startsAt)} – {localTime(activity.endsAt)}</p>
              </div>
              <span className={"v2-org-status" + (activity.status === "scheduled" ? " is-verified" : "")}>
                {activity.status === "scheduled" ? "Programmé" : "Annulé"}
              </span>
            </div>
            {activity.location ? <p>Lieu : {activity.location}</p> : null}
          </article>
        ))}
      </div>
    </section>
  );
}
