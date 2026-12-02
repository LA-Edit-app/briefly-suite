import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BrandDialog } from "@/components/brands/BrandDialog";
import { MergeBrandDialog } from "@/components/brands/MergeBrandDialog";
import { useBrands, type BrandWithUsage } from "@/hooks/useBrands";
import { useCurrentUserRole } from "@/hooks/useAgencyMembers";
import { liveCampaignLabel } from "@/lib/brands";

const Brands = () => {
  const navigate = useNavigate();
  const { data: brands = [], isLoading, error } = useBrands();
  const { data: currentRole } = useCurrentUserRole();
  const canEdit = currentRole !== undefined && currentRole !== "creator";

  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BrandWithUsage | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSource, setMergeSource] = useState<BrandWithUsage | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...brands].sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return sorted;
    return sorted.filter(
      (b) => b.name.toLowerCase().includes(q) || (b.contact_name ?? "").toLowerCase().includes(q),
    );
  }, [brands, search]);

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (brand: BrandWithUsage) => {
    if (!canEdit) return;
    setEditing(brand);
    setDialogOpen(true);
  };
  const startMerge = (brand: BrandWithUsage) => {
    setDialogOpen(false);
    setMergeSource(brand);
    setMergeOpen(true);
  };

  return (
    <DashboardLayout title="Brands">
      <div className="space-y-6 animate-fade-in">
        <div className="relative sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search brands or contacts..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle>Brand directory</CardTitle>
            {canEdit && <Button onClick={openAdd}>+ Add brand</Button>}
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="text-muted-foreground">Loading brands...</div>
            ) : error ? (
              <div className="text-destructive">Failed to load brands</div>
            ) : brands.length === 0 ? (
              <p className="text-muted-foreground">
                No brands yet. Add your first brand, or they'll be created when you add campaigns.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Brand</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Live campaigns</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((brand) => (
                    <TableRow
                      key={brand.id}
                      className={canEdit ? "cursor-pointer" : undefined}
                      onClick={() => openEdit(brand)}
                    >
                      <TableCell className="font-medium">
                        {canEdit ? (
                          <button
                            type="button"
                            className="text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(brand);
                            }}
                          >
                            {brand.name}
                          </button>
                        ) : (
                          brand.name
                        )}
                      </TableCell>
                      <TableCell>
                        <div>{brand.contact_name}</div>
                        {brand.contact_title && (
                          <div className="text-sm text-muted-foreground">{brand.contact_title}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        {brand.email && (
                          <a
                            href={`mailto:${brand.email}`}
                            className="text-primary hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {brand.email}
                          </a>
                        )}
                      </TableCell>
                      <TableCell>{brand.phone}</TableCell>
                      <TableCell>
                        {brand.liveCampaigns.length === 0 ? (
                          <span className="text-muted-foreground">No live campaigns</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {brand.liveCampaigns.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                className="inline-flex items-center rounded-full bg-secondary text-secondary-foreground px-2.5 py-0.5 text-xs font-semibold hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate("/campaign-tracker", {
                                    state: { campaignId: c.id, creatorId: c.creatorId ?? undefined },
                                  });
                                }}
                              >
                                {liveCampaignLabel(c.title, c.creatorName)}
                              </button>
                            ))}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
      <BrandDialog open={dialogOpen} onOpenChange={setDialogOpen} brand={editing} onMerge={startMerge} />
      <MergeBrandDialog open={mergeOpen} onOpenChange={setMergeOpen} source={mergeSource} brands={brands} />
    </DashboardLayout>
  );
};

export default Brands;
