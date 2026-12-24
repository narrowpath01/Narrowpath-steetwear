import ExploreStorefront from "@/components/ExploreStorefront";

export const revalidate = 60;

interface ExplorePageProps {
  searchParams: Promise<{ gender?: string }>;
}

export default async function ExplorePage({ searchParams }: ExplorePageProps) {
  const { gender } = await searchParams;
  const initialGender =
    gender?.toLowerCase() === "women" ? "women" : "men";

  return <ExploreStorefront initialGender={initialGender} />;
}
