import { Button } from "@/components/ui/button";
export function SmsViewTabs({
  label,
  options,
  value,
  onChange,
  panelId,
}: {
  label: string;
  options: Array<[string, string]>;
  value: string;
  onChange: (value: string) => void;
  panelId: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="my-5 flex flex-wrap gap-2"
      onKeyDown={(event) => {
        const index = options.findIndex(([key]) => key === value);
        const next =
          event.key === "ArrowRight"
            ? (index + 1) % options.length
            : event.key === "ArrowLeft"
              ? (index - 1 + options.length) % options.length
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? options.length - 1
                  : null;
        if (next === null) return;
        event.preventDefault();
        const key = options[next]?.[0];
        if (!key) return;
        onChange(key);
        const tabs = event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
        tabs[next]?.focus();
      }}
    >
      {options.map(([key, title]) => (
        <Button
          key={key}
          id={`${panelId}-tab-${key}`}
          role="tab"
          aria-selected={value === key}
          aria-controls={panelId}
          tabIndex={value === key ? 0 : -1}
          variant={value === key ? "secondary" : "ghost"}
          onClick={() => onChange(key)}
        >
          {title}
        </Button>
      ))}
    </div>
  );
}
