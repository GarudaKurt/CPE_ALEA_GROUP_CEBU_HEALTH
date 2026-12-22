"use client";
import { Eye, Pencil, PackagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
export function RecordActions({
  onView,
  onEdit,
  onStock,
  onDelete,
}: {
  onView: () => void;
  onEdit?: () => void;
  onStock?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="record-actions">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="View record"
        title="View record"
        onClick={onView}
      >
        <Eye />
      </Button>
      {onEdit && <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Edit record"
        title="Edit record"
        onClick={onEdit}
      >
        <Pencil />
      </Button>}
      {onStock && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Update stock"
          title="Update stock"
          onClick={onStock}
        >
          <PackagePlus />
        </Button>
      )}
      {onDelete && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Delete record"
          title="Delete record"
          className="text-destructive"
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      )}
    </div>
  );
}
