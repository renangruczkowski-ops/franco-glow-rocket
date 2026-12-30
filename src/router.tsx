import { dehydrate, hydrate, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    dehydrate: () => {
      const publicKeys = new Set([
        "public-site-settings",
        "storefront-catalog",
        "section-visibility",
        "home-hero-banners",
      ]);
      return {
        publicQueriesJson: JSON.stringify(
          dehydrate(queryClient, {
            shouldDehydrateMutation: () => false,
            shouldDehydrateQuery: (query) =>
              query.state.status === "success" && publicKeys.has(String(query.queryKey[0])),
          }),
        ),
      };
    },
    hydrate: (data) => {
      hydrate(queryClient, JSON.parse(data.publicQueriesJson));
    },
  });

  return router;
};
