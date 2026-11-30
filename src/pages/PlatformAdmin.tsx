import { useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UsersTab } from "@/components/platform-admin/UsersTab";
import { ThemesTab } from "@/components/platform-admin/ThemesTab";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Building2, Users, ClipboardList, Search, ShieldCheck, Plus, Palette } from "lucide-react";
import { toast } from "sonner";
import { useIsPlatformAdmin, useAllAgencies, useToggleAgencyStatus, useCreateAgency, type AgencyRow } from "@/hooks/usePlatformAdmin";
import { useProfile } from "@/hooks/useDatabase";
import { AgencySheet } from "@/components/platform-admin/AgencySheet";
import { agencyNameError } from "@/lib/agencyName";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function PlatformAdmin() {
  const { data: profile, isLoading: profileLoading } = useProfile();
  const isPlatformAdmin = useIsPlatformAdmin();
  const { data: agencies = [], isLoading, error } = useAllAgencies();
  const toggleStatus = useToggleAgencyStatus();
  const createAgency = useCreateAgency();

  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tab = requestedTab === "users" || requestedTab === "themes" ? requestedTab : "agencies";
  const [search, setSearch] = useState("");
  const [selectedAgency, setSelectedAgency] = useState<AgencyRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [newAgencyOpen, setNewAgencyOpen] = useState(false);
  const [newAgencyName, setNewAgencyName] = useState("");

  // Wait for profile to load before deciding access
  if (profileLoading) return <div className="min-h-screen bg-background" />;
  if (!isPlatformAdmin) return <Navigate to="/" replace />;

  const handleCreateAgency = async () => {
    if (!newAgencyName.trim()) return;
    try {
      await createAgency.mutateAsync({ name: newAgencyName });
      setNewAgencyOpen(false);
      setNewAgencyName("");
      toast.success("Agency created");
    } catch (e: unknown) {
      toast.error(agencyNameError(e));
    }
  };

  const handleRowClick = (agency: AgencyRow) => {
    setSelectedAgency(agency);
    setSheetOpen(true);
  };

  const filtered = agencies.filter((a) =>
    a.name.toLowerCase().includes(search.toLowerCase()) ||
    a.admins.some((p) => (p.email ?? "").toLowerCase().includes(search.toLowerCase()))
  );

  const totalMembers = agencies.reduce((s, a) => s + a.member_count, 0);
  const totalCampaigns = agencies.reduce((s, a) => s + a.campaign_count, 0);
  const activeCount = agencies.filter((a) => a.is_active).length;

  const handleToggle = async (id: string, currentlyActive: boolean) => {
    try {
      await toggleStatus.mutateAsync({ id, is_active: !currentlyActive });
      toast.success(currentlyActive ? "Agency suspended" : "Agency activated");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to update agency status");
    }
  };

  return (
    <>
    <DashboardLayout title="Platform Admin">
      <div className="space-y-6 animate-fade-in">

        {/* Header */}
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary" />
          <p className="text-sm text-muted-foreground">
            Signed in as <span className="font-medium text-foreground">{profile?.email}</span>
          </p>
        </div>

        <Tabs
          value={tab}
          onValueChange={(v) => setSearchParams(v === "agencies" ? {} : { tab: v }, { replace: true })}
        >
          <TabsList>
            <TabsTrigger value="agencies" className="gap-1.5">
              <Building2 className="w-3.5 h-3.5" /> Agencies
            </TabsTrigger>
            <TabsTrigger value="users" className="gap-1.5">
              <Users className="w-3.5 h-3.5" /> Users
            </TabsTrigger>
            <TabsTrigger value="themes" className="gap-1.5">
              <Palette className="w-3.5 h-3.5" /> Themes
            </TabsTrigger>
          </TabsList>

          <TabsContent value="agencies" className="space-y-6 mt-4">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4 pb-3">
              <p className="text-2xl font-bold">{agencies.length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Total agencies</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <p className="text-2xl font-bold">{activeCount}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Active</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <p className="text-2xl font-bold">{totalMembers}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Total members</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <p className="text-2xl font-bold">{totalCampaigns}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Total campaigns</p>
            </CardContent>
          </Card>
        </div>

        {/* Agency table */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="text-base font-semibold">Agencies</CardTitle>
              <div className="flex items-center gap-2">
                <div className="relative w-48">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search name or admin…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-8 pl-8 text-sm"
                  />
                </div>
                <Button size="sm" className="h-8 gap-1 text-xs" onClick={() => setNewAgencyOpen(true)}>
                  <Plus className="w-3.5 h-3.5" /> New Agency
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {isLoading && (
              <p className="text-sm text-muted-foreground py-6 text-center">Loading agencies…</p>
            )}
            {error && (
              <p className="text-sm text-destructive py-6 text-center">Failed to load agencies</p>
            )}
            {!isLoading && !error && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="text-left pb-2 pr-4 font-medium">Agency</th>
                      <th className="text-left pb-2 pr-4 font-medium">Admins</th>
                      <th className="text-left pb-2 pr-4 font-medium">
                        <span className="flex items-center gap-1"><Users className="w-3 h-3" /> Members</span>
                      </th>
                      <th className="text-left pb-2 pr-4 font-medium">
                        <span className="flex items-center gap-1"><ClipboardList className="w-3 h-3" /> Campaigns</span>
                      </th>
                      <th className="text-left pb-2 pr-4 font-medium">Created</th>
                      <th className="text-left pb-2 pr-4 font-medium">Status</th>
                      <th className="pb-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-muted-foreground">
                          No agencies found
                        </td>
                      </tr>
                    )}
                    {filtered.map((agency) => {
                      const firstAdmin = agency.admins[0];
                      const adminName = firstAdmin
                        ? [firstAdmin.first_name, firstAdmin.last_name].filter(Boolean).join(" ") || firstAdmin.email
                        : "—";
                      const moreAdmins = agency.admins.length - 1;

                      return (
                        <tr
                          key={agency.id}
                          className="group hover:bg-muted/40 transition-colors cursor-pointer"
                          onClick={() => handleRowClick(agency)}
                        >
                          <td className="py-2.5 pr-4">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                                <Building2 className="w-3.5 h-3.5 text-primary" />
                              </div>
                              <span className="font-medium">{agency.name}</span>
                            </div>
                          </td>
                          <td className="py-2.5 pr-4 text-muted-foreground text-xs">
                            <div>
                              {adminName}
                              {moreAdmins > 0 && <span className="opacity-70"> +{moreAdmins}</span>}
                            </div>
                            {firstAdmin?.email && adminName !== firstAdmin.email && (
                              <div className="text-[10px] opacity-70">{firstAdmin.email}</div>
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-muted-foreground">{agency.member_count}</td>
                          <td className="py-2.5 pr-4 text-muted-foreground">{agency.campaign_count}</td>
                          <td className="py-2.5 pr-4 text-muted-foreground text-xs">{formatDate(agency.created_at)}</td>
                          <td className="py-2.5 pr-4">
                            <Badge
                              variant="outline"
                              className={
                                agency.is_active
                                  ? "border-green-400/60 text-green-600 dark:text-green-500 text-[10px]"
                                  : "border-red-400/60 text-red-600 dark:text-red-400 text-[10px]"
                              }
                            >
                              {agency.is_active ? "Active" : "Suspended"}
                            </Badge>
                          </td>
                          <td className="py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  {agency.is_active ? "Suspend" : "Activate"}
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    {agency.is_active ? "Suspend" : "Activate"} {agency.name}?
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    {agency.is_active
                                      ? "The agency will be marked as suspended. Access enforcement will be added in a future update."
                                      : "The agency will be marked as active again."}
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => void handleToggle(agency.id, agency.is_active)}
                                    className={agency.is_active ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
                                  >
                                    {agency.is_active ? "Suspend" : "Activate"}
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
          </TabsContent>

          <TabsContent value="users" className="mt-4">
            <UsersTab />
          </TabsContent>

          <TabsContent value="themes" className="mt-4">
            <ThemesTab />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>

      {/* Agency detail sheet */}
      <AgencySheet
        agency={selectedAgency}
        open={sheetOpen}
        onOpenChange={(o) => {
          setSheetOpen(o);
          if (!o) setSelectedAgency(null);
        }}
      />

      {/* New Agency dialog */}
      <Dialog open={newAgencyOpen} onOpenChange={setNewAgencyOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New Agency</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Label htmlFor="na-name" className="text-xs">Agency name *</Label>
            <Input
              id="na-name"
              placeholder="Acme Agency"
              value={newAgencyName}
              onChange={(e) => setNewAgencyName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleCreateAgency()}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNewAgencyOpen(false)}>Cancel</Button>
            <Button
              onClick={() => void handleCreateAgency()}
              disabled={!newAgencyName.trim() || createAgency.isPending}
            >
              {createAgency.isPending ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
