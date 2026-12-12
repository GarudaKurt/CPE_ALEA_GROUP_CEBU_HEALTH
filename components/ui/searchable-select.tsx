"use client";
import { useState, type ComponentProps } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

type SearchableSelectProps = Pick<
  ComponentProps<"button">,
  "id" | "ref" | "onBlur" | "aria-invalid" | "aria-describedby" | "disabled"
> & {
  value: string;
  onChange: (value: string) => void;
  label: string;
  options: { value: string; label: string }[];
};
export function SearchableSelect({
  value,
  onChange,
  label,
  options,
  ...props
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          {...props}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          className="searchable-select-trigger"
        >
          <span>
            {options.find((o) => o.value === value)?.label ??
              `Select ${label.toLowerCase()}`}
          </span>
          <ChevronsUpDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="searchable-select-content" align="start">
        <Command>
          <CommandInput placeholder={`Search ${label.toLowerCase()}…`} />
          <CommandList>
            <CommandEmpty>No matching options.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={`${option.label} ${option.value}`}
                  onSelect={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={
                      value === option.value ? "opacity-100" : "opacity-0"
                    }
                  />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
