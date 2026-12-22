"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "./shared";
import { dateInput, inputToIso } from "@/lib/format";
import { DatePicker } from "@/components/ui/date-picker";
import { SearchableSelect } from "@/components/ui/searchable-select";

export interface FormField {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "tel"
    | "date"
    | "searchable-select"
    | "number"
    | "select"
    | "textarea"
    | "datetime"
    | "checkbox";
  required?: boolean;
  options?: { value: string; label: string }[];
  selectionDefaults?: (value: string) => Record<string, string | number>;
  hint?: string;
  disabled?: boolean;
  readOnly?: boolean;
  min?: string;
  max?: string;
  autoComplete?: string;
}
type Values = Record<string, unknown>;
export function FormSheet({
  title,
  description,
  fields,
  defaults,
  schema,
  onSave,
  onClose,
  open = true,
  beforeFields,
  sectionHeading,
  showSubmit = true,
  submitLabel = "Save changes",
  successMessage = "Changes saved",
  linkedValues = {},
  fieldsClassName = "",
  footerAction,
}: {
  title: string;
  description?: string;
  fields: FormField[];
  defaults: Values;
  schema: z.ZodType;
  onSave: (values: Values) => Promise<void>;
  onClose: () => void;
  open?: boolean;
  beforeFields?: ReactNode;
  sectionHeading?: string;
  showSubmit?: boolean;
  submitLabel?: string;
  successMessage?: string;
  linkedValues?: Values;
  fieldsClassName?: string;
  footerAction?: (applyValues: (values: Record<string, string>) => void, disabled: boolean) => ReactNode;
}) {
  const [discard, setDiscard] = useState(false);
  const resolver = zodResolver(schema as z.ZodType<Values, Values>);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<Values>({ defaultValues: defaults, resolver });
  const linkedKey = JSON.stringify(linkedValues);
  useEffect(() => {
    for (const [name, value] of Object.entries(JSON.parse(linkedKey) as Values))
      setValue(name, value, { shouldDirty: true });
  }, [linkedKey, setValue]);
  useEffect(() => {
    if (!isDirty) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [isDirty]);
  function requestClose() {
    if (!open || isSubmitting) return;
    if (isDirty) setDiscard(true);
    else onClose();
  }
  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <SheetContent
          className="record-sheet"
          onInteractOutside={(event) => {
            // Editors close through Cancel, Close, or Escape. Portaled calendars,
            // comboboxes, and nested Sheets must never dismiss a draft on focus changes.
            event.preventDefault();
          }}
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>
              {description ??
                "Fields marked * are required."}
            </SheetDescription>
          </SheetHeader>
          <form
            className="sheet-form"
            onSubmit={handleSubmit(async (values) => {
              try {
                await onSave(values);
                toast.success(successMessage);
                onClose();
              } catch (error) {
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "Unable to save. Please retry.",
                );
              }
            })}
            noValidate
          >
            <fieldset
              disabled={isSubmitting}
              className={`sheet-fields ${fieldsClassName}`}
            >
              {sectionHeading && (
                <legend className="form-section-heading">
                  {sectionHeading}
                </legend>
              )}
              {beforeFields}
              {fields.map((field) => (
                <div
                  className="dashboard-field"
                  key={field.name}
                  data-field={field.name}
                >
                  <Label htmlFor={`form-${field.name}`}>
                    {field.label}
                    {field.required && <span aria-hidden="true"> *</span>}
                  </Label>
                  {field.type === "select" ||
                  field.type === "checkbox" ||
                  field.type === "date" ||
                  field.type === "searchable-select" ||
                  field.type === "datetime" ? (
                    <Controller
                      name={field.name}
                      control={control}
                      render={({ field: controlled }) => {
                        const common = {
                          id: `form-${field.name}`,
                          "aria-invalid": Boolean(errors[field.name]),
                          "aria-required": field.required,
                          "aria-describedby": errors[field.name]
                            ? `${field.name}-error`
                            : undefined,
                        };
                        if (field.type === "date")
                          return (
                            <DatePicker
                              {...common}
                              ref={controlled.ref}
                              onBlur={controlled.onBlur}
                              label={field.label}
                              value={String(controlled.value ?? "")}
                              onChange={controlled.onChange}
                              min={field.min}
                              max={field.max}
                            />
                          );
                        if (field.type === "searchable-select")
                          return (
                            <SearchableSelect
                              {...common}
                              ref={controlled.ref}
                              onBlur={controlled.onBlur}
                              label={field.label}
                              value={String(controlled.value ?? "")}
                              onChange={controlled.onChange}
                              options={field.options ?? []}
                            />
                          );
                        if (field.type === "select")
                          return (
                            <Select
                              name={controlled.name}
                              value={String(controlled.value ?? "")}
                              onValueChange={value => {
                                controlled.onChange(value);
                                for (const [name, dependent] of Object.entries(field.selectionDefaults?.(value) ?? {}))
                                  setValue(name, dependent, { shouldValidate: true });
                              }}
                              disabled={field.disabled}
                            >
                              <SelectTrigger
                                {...common}
                                ref={controlled.ref}
                                onBlur={controlled.onBlur}
                                className="w-full"
                              >
                                <SelectValue
                                  placeholder={`Select ${field.label.toLowerCase()}`}
                                />
                              </SelectTrigger>
                              <SelectContent>
                                {field.options?.map((option) => (
                                  <SelectItem
                                    value={option.value}
                                    key={option.value}
                                  >
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          );
                        if (field.type === "checkbox")
                          return (
                            <Checkbox
                              {...common}
                              ref={controlled.ref}
                              checked={Boolean(controlled.value)}
                              onCheckedChange={(value) =>
                                controlled.onChange(value === true)
                              }
                            />
                          );
                        return (
                          <Input
                            {...common}
                            ref={controlled.ref}
                            type="datetime-local"
                            value={
                              controlled.value
                                ? dateInput(String(controlled.value))
                                : ""
                            }
                            onBlur={controlled.onBlur}
                            onChange={(event) =>
                              controlled.onChange(
                                event.target.value
                                  ? inputToIso(event.target.value)
                                  : null,
                              )
                            }
                          />
                        );
                      }}
                    />
                  ) : field.type === "textarea" ? (
                    <Textarea
                      id={`form-${field.name}`}
                      required={field.required}
                      {...register(field.name)}
                      aria-invalid={Boolean(errors[field.name])}
                      aria-describedby={
                        errors[field.name] ? `${field.name}-error` : undefined
                      }
                    />
                  ) : (
                    <Input
                      id={`form-${field.name}`}
                      autoComplete={field.autoComplete}
                      required={field.required}
                      type={field.type ?? "text"}
                      {...register(field.name, {
                        valueAsNumber: field.type === "number",
                      })}
                      disabled={field.disabled}
                      readOnly={field.readOnly}
                      aria-invalid={Boolean(errors[field.name])}
                      aria-describedby={
                        errors[field.name] ? `${field.name}-error` : undefined
                      }
                    />
                  )}
                  {field.hint && <p className="field-hint">{field.hint}</p>}
                  {errors[field.name] && (
                    <p className="field__error" id={`${field.name}-error`}>
                      {String(errors[field.name]?.message)}
                    </p>
                  )}
                </div>
              ))}
            </fieldset>
            <div className={footerAction ? "sheet-form-footer flex-wrap" : "sheet-form-footer"}>
              {footerAction?.((values) => {
                for (const [name, value] of Object.entries(values))
                  setValue(name, value, { shouldDirty: true, shouldValidate: true });
              }, isSubmitting)}
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={requestClose}
              >
                Cancel
              </Button>
              {showSubmit && (
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="animate-spin" />}
                  {submitLabel}
                </Button>
              )}
            </div>
          </form>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={discard && open}
        title="Discard unsaved changes?"
        description="Your changes have not been saved. Close this form and discard them?"
        onClose={() => setDiscard(false)}
        onConfirm={onClose}
        confirmLabel="Discard changes"
        destructive
      />
    </>
  );
}

export function DetailSheet({
  title,
  entries,
  onClose,
}: {
  title: string;
  entries: [string, string | number | null][];
  onClose: () => void;
}) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="record-sheet">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            Department record details.
          </SheetDescription>
        </SheetHeader>
        <dl className="detail-list">
          {entries.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
        <div className="p-5">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
