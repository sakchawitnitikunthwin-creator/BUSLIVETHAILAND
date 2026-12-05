import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteLayout } from "@/components/layout/site-header";
import { SkeletonRegion } from "@/components/ui/skeletons";
import { RouteDetail, RouteDetailSkeleton } from "./route-detail";

export const metadata: Metadata = { title: "รายละเอียดเส้นทาง" };

// Static export cannot pre-render one page per route id, so the id travels in the query
// string (/route/?id=…) and the detail is rendered on the client.
export default function RoutePage() {
  return (
    <SiteLayout bleed>
      <Suspense
        fallback={
          <SkeletonRegion>
            <RouteDetailSkeleton />
          </SkeletonRegion>
        }
      >
        <RouteDetail />
      </Suspense>
    </SiteLayout>
  );
}
