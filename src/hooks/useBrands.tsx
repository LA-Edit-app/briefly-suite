import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAgencyId } from './useDatabase';

export type Brand = Database['public']['Tables']['brands']['Row'];

export type BrandLiveCampaign = {
  id: string;
  title: string;
  creatorId: string | null;
  creatorName: string | null;
};

export type BrandWithUsage = Brand & {
  campaignCount: number;
  liveCampaigns: BrandLiveCampaign[];
};

type BrandFields = {
  name: string;
  contact_name?: string | null;
  contact_title?: string | null;
  email?: string | null;
  phone?: string | null;
};

// All brands in the agency, each with how many campaigns use it and which are live.
export const useBrands = () => {
  const { data: agencyId } = useAgencyId();

  return useQuery({
    queryKey: ['brands', agencyId],
    enabled: !!agencyId,
    queryFn: async (): Promise<BrandWithUsage[]> => {
      const { data, error } = await supabase
        .from('brands')
        .select('*, campaigns(id, title, campaign_status, creator_id, creators(name))')
        .eq('agency_id', agencyId!)
        .order('name');
      if (error) throw error;

      return (data ?? []).map(({ campaigns, ...brand }) => {
        const linked = campaigns ?? [];
        return {
          ...brand,
          campaignCount: linked.length,
          liveCampaigns: linked
            .filter((c) => c.campaign_status === 'active')
            .map((c) => ({
              id: c.id,
              title: c.title,
              creatorId: c.creator_id,
              creatorName: c.creators?.name ?? null,
            })),
        };
      });
    },
  });
};

export const useCreateBrand = () => {
  const queryClient = useQueryClient();
  const { data: agencyId } = useAgencyId();

  return useMutation<Brand, Error, BrandFields>({
    mutationFn: async (brand) => {
      if (!agencyId) throw new Error('No agency found');
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from('brands')
        .insert({
          ...brand,
          name: brand.name.trim(),
          agency_id: agencyId,
          created_by: user?.id ?? undefined,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    // Returned so mutateAsync resolves once the brand list has refetched
    // (a new brand is then in the list before the picker selects it).
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['brands'] }),
  });
};

export const useUpdateBrand = () => {
  const queryClient = useQueryClient();

  return useMutation<Brand, Error, { id: string } & Partial<BrandFields>>({
    mutationFn: async ({ id, ...updates }) => {
      const { data, error } = await supabase
        .from('brands')
        .update({
          ...updates,
          ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
        })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    // Returned so mutateAsync resolves once the lists have refetched.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['brands'] }),
        // Campaigns display their brand's name.
        queryClient.invalidateQueries({ queryKey: ['campaigns'] }),
      ]),
  });
};

export const useDeleteBrand = () => {
  const queryClient = useQueryClient();

  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const { error } = await supabase.from('brands').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['brands'] }),
  });
};

// Moves every campaign from `sourceId` onto `targetId` and removes the source.
// Resolves to the number of campaigns moved.
export const useMergeBrands = () => {
  const queryClient = useQueryClient();

  return useMutation<number, Error, { sourceId: string; targetId: string }>({
    mutationFn: async ({ sourceId, targetId }) => {
      const { data, error } = await supabase.rpc('merge_brands', {
        p_source: sourceId,
        p_target: targetId,
      });
      if (error) throw error;
      return data ?? 0;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['brands'] }),
        queryClient.invalidateQueries({ queryKey: ['campaigns'] }),
      ]),
  });
};
