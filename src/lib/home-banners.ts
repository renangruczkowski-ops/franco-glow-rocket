import { queryOptions, useQuery } from "@tanstack/react-query";
import { getHomeBanners } from "@/lib/home-banners.functions";

export const HOME_BANNERS_QUERY = ["home-hero-banners"] as const;
export const homeBannersQuery = queryOptions({
  queryKey: HOME_BANNERS_QUERY,
  queryFn: () => getHomeBanners(),
  staleTime: 30_000,
});
export function useHomeBanners() {
  return useQuery(homeBannersQuery);
}
