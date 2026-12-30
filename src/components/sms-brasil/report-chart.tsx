import { money } from "@/lib/sms-brasil/domain";
export function SmsReportChart({
  title,
  rows,
  monetary = false,
}: {
  title: string;
  rows: Array<{ label: string; count: number; revenueCents: number }>;
  monetary?: boolean;
}) {
  const maximum = Math.max(1, ...rows.map((r) => (monetary ? r.revenueCents : r.count)));
  return (
    <section className="sms-report-chart">
      <h2 className="text-lg font-bold">{title}</h2>
      {!rows.length ? (
        <p className="mt-4 text-sm text-muted-foreground">Sem vendas confirmadas no período.</p>
      ) : (
        <ul className="mt-5 space-y-3">
          {rows.map((row) => (
            <li
              key={row.label}
              className="grid grid-cols-[minmax(0,1fr)_minmax(3rem,2fr)_auto] items-center gap-3 text-xs"
            >
              <span className="break-words">{row.label}</span>
              <progress
                className="sms-progress w-full"
                max={maximum}
                value={monetary ? row.revenueCents : row.count}
                aria-label={`${title}: ${row.label}`}
              />
              <span className="font-semibold">
                {monetary ? money(row.revenueCents) : row.count}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
