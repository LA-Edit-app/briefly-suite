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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCreateBrand,
  useDeleteBrand,
  useUpdateBrand,
  type BrandWithUsage,
} from "@/hooks/useBrands";
import { PLACEHOLDER_BRAND_MESSAGE, brandNameError, campaignsCountLabel, isPlaceholderBrand } from "@/lib/brands";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface BrandDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null means Add. */
  brand: BrandWithUsage | null;
  onMerge: (brand: BrandWithUsage) => void;
}

export function BrandDialog({ open, onOpenChange, brand, onMerge }: BrandDialogProps) {
  const createBrand = useCreateBrand();
  const updateBrand = useUpdateBrand();
  const deleteBrand = useDeleteBrand();

  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactTitle, setContactTitle] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [nameError, setNameError] = useState("");
  const [emailError, setEmailError] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(brand?.name ?? "");
    setContactName(brand?.contact_name ?? "");
    setContactTitle(brand?.contact_title ?? "");
    setEmail(brand?.email ?? "");
    setPhone(brand?.phone ?? "");
    setNameError("");
    setEmailError("");
  }, [open, brand]);

  const saving = createBrand.isPending || updateBrand.isPending;
  const inUse = brand ? brand.campaignCount > 0 : false;

  const handleSave = async () => {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    let invalid = false;
    if (!trimmedName) {
      setNameError("Brand name is required");
      invalid = true;
    } else if (isPlaceholderBrand(trimmedName)) {
      setNameError(PLACEHOLDER_BRAND_MESSAGE);
      invalid = true;
    }
    if (trimmedEmail && !EMAIL_RE.test(trimmedEmail)) {
      setEmailError("Enter a valid email");
      invalid = true;
    }
    if (invalid) return;

    const fields = {
      name: trimmedName,
      contact_name: contactName.trim() || null,
      contact_title: contactTitle.trim() || null,
      email: trimmedEmail || null,
      phone: phone.trim() || null,
    };
    try {
      if (brand) {
        await updateBrand.mutateAsync({ id: brand.id, ...fields });
      } else {
        await createBrand.mutateAsync(fields);
      }
      onOpenChange(false);
    } catch (err) {
      setNameError(brandNameError(err, trimmedName) || "Could not save brand");
    }
  };

  const handleDelete = async () => {
    if (!brand) return;
    try {
      await deleteBrand.mutateAsync(brand.id);
      onOpenChange(false);
    } catch (err) {
      toast.error(brandNameError(err, brand.name) || "Could not delete brand");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{brand ? "Edit brand" : "Add brand"}</DialogTitle>
          <DialogDescription className="sr-only">Brand contact details</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="brand-name">Brand name</Label>
            <Input
              id="brand-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError("");
              }}
            />
            {nameError && <p className="text-sm text-destructive">{nameError}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-contact-name">Contact name</Label>
            <Input id="brand-contact-name" value={contactName} onChange={(e) => setContactName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-contact-title">Job title</Label>
            <Input id="brand-contact-title" value={contactTitle} onChange={(e) => setContactTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-email">Email</Label>
            <Input
              id="brand-email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError("");
              }}
            />
            {emailError && <p className="text-sm text-destructive">{emailError}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-phone">Phone</Label>
            <Input id="brand-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          {brand && inUse && (
            <p className="text-sm text-muted-foreground">
              {`Used by ${campaignsCountLabel(brand.campaignCount)}. Use Merge into… to move them to another brand.`}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {brand ? (
            <div className="flex gap-2">
              <Button
                variant="destructive"
                disabled={inUse || deleteBrand.isPending}
                onClick={handleDelete}
              >
                Delete brand
              </Button>
              <Button variant="outline" onClick={() => onMerge(brand)}>
                Merge into…
              </Button>
            </div>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
