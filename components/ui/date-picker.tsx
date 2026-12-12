"use client";

import { useState, type ComponentProps } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

/** Calendar values represent date-only labels, so never parse them as UTC timestamps. */
function fromDateKey(value?: string) {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toDateKey(value: Date) {
  return [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, "0"),
    String(value.getDate()).padStart(2, "0"),
  ].join("-");
}

interface DatePickerProps extends Pick<
  ComponentProps<"button">,
  "ref" | "onBlur" | "aria-invalid" | "aria-describedby" | "disabled"
> {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
}

export function DatePicker({
  id,
  label,
  value,
  onChange,
  min,
  max,
  ...props
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = fromDateKey(value);
  const minDate = fromDateKey(min);
  const maxDate = fromDateKey(max);
  const formatted = selected?.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  function select(date: Date | undefined) {
    onChange(date ? toDateKey(date) : "");
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          {...props}
          id={id}
          type="button"
          variant="outline"
          className="date-picker-trigger"
          data-empty={!value}
          aria-label={`${label}: ${formatted ?? "Choose a date"}`}
        >
          <CalendarDays aria-hidden="true" />
          <span>{formatted ?? "Choose a date"}</span>
          <ChevronDown aria-hidden="true" className="date-picker-chevron" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="date-picker-popover">
        <div className="date-picker-heading">
          <span>{label}</span>
          <span>Philippine time</span>
        </div>
        <Calendar
          mode="single"
          selected={selected}
          onSelect={select}
          defaultMonth={selected ?? maxDate ?? minDate}
          captionLayout="dropdown"
          startMonth={new Date(minDate?.getFullYear() ?? 1900, 0, 1)}
          endMonth={new Date(2100, 11, 1)}
          disabled={[
            ...(minDate ? [{ before: minDate }] : []),
            ...(maxDate ? [{ after: maxDate }] : []),
          ]}
          autoFocus
        />
        <div className="date-picker-footer">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!value}
            onClick={() => select(undefined)}
          >
            Clear date
          </Button>
          <Button type="button" size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
