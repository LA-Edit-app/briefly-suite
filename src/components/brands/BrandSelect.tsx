import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useBrands, useCreateBrand } from "@/hooks/useBrands";
import { brandNameError, normalizeBrandName } from "@/lib/brands";
import { cn } from "@/lib/utils";

interface BrandSelectProps {
  value: string | null;
  onChange: (brandId: string, brandName: string) => void;
  canCreate: boolean;
  compact?: boolean;
  placeholder?: string;
  disabled?: boolean;
}

export function BrandSelect({
  value,
  onChange,
  canCreate,
  compact = false,
  placeholder = "Select brand",
  disabled = false,
}: BrandSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { data: brands = [] } = useBrands();
  const createBrand = useCreateBrand();

  const selected = brands.find((b) => b.id === value);
  const typed = search.trim();
  const needle = normalizeBrandName(search);
  const filtered = brands.filter((b) => normalizeBrandName(b.name).includes(needle));
  const exact = brands.some((b) => normalizeBrandName(b.name) === needle);
  const showAdd = canCreate && typed !== "" && !exact;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };

  const select = (id: string, name: string) => {
    onChange(id, name);
    handleOpenChange(false);
  };

  const add = async () => {
    try {
      const brand = await createBrand.mutateAsync({ name: typed });
      select(brand.id, brand.name);
    } catch (err) {
      toast.error(brandNameError(err, typed) || "Could not save brand");
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={compact ? "ghost" : "outline"}
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "justify-between font-normal",
            compact ? "h-8 w-full border-0 px-2 shadow-none" : "w-full",
            !selected && "text-muted-foreground",
          )}
        >
          <span className="truncate">{selected ? selected.name : placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[260px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search brands" value={search} onValueChange={setSearch} />
          <CommandList>
            {filtered.length === 0 && !showAdd && <CommandEmpty>No brands found.</CommandEmpty>}
            <CommandGroup>
              {filtered.map((b) => (
                <CommandItem key={b.id} value={b.id} onSelect={() => select(b.id, b.name)}>
                  <Check className={cn("mr-2 h-4 w-4", b.id === value ? "opacity-100" : "opacity-0")} />
                  {b.name}
                </CommandItem>
              ))}
              {showAdd && (
                <CommandItem value="__add__" onSelect={add}>
                  {`+ Add "${typed}"`}
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
