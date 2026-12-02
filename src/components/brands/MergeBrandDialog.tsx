import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useMergeBrands, type BrandWithUsage } from "@/hooks/useBrands";
import { brandNameError, campaignsCountLabel } from "@/lib/brands";

interface MergeBrandDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: BrandWithUsage | null;
  brands: BrandWithUsage[];
}

export function MergeBrandDialog({ open, onOpenChange, source, brands }: MergeBrandDialogProps) {
  const mergeBrands = useMergeBrands();
  const [targetId, setTargetId] = useState<string | null>(null);

  useEffect(() => {
    if (open) setTargetId(null);
  }, [open, source?.id]);

  if (!source) return null;

  const others = brands.filter((b) => b.id !== source.id);
  const target = others.find((b) => b.id === targetId) ?? null;

  const handleConfirm = async () => {
    if (!target) return;
    try {
      const moved = await mergeBrands.mutateAsync({ sourceId: source.id, targetId: target.id });
      toast.success(`Merged: ${campaignsCountLabel(moved)} moved to ${target.name}`);
      onOpenChange(false);
    } catch (err) {
      toast.error(brandNameError(err, source.name) || "Could not merge brands");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{`Merge ${source.name} into…`}</DialogTitle>
          <DialogDescription>Choose the brand to keep.</DialogDescription>
        </DialogHeader>
        <Command className="border rounded-md">
          <CommandInput placeholder="Search brands" />
          <CommandList>
            <CommandEmpty>No brands found.</CommandEmpty>
            {others.map((b) => (
              <CommandItem
                key={b.id}
                value={b.name}
                onSelect={() => setTargetId(b.id)}
                className={b.id === targetId ? "bg-accent" : undefined}
              >
                {b.name}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        {target && (
          <p className="text-sm">
            {`Move ${campaignsCountLabel(source.campaignCount)} from ${source.name} to ${target.name} and delete ${source.name}? This can't be undone.`}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={!target || mergeBrands.isPending} onClick={handleConfirm}>
            Merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
