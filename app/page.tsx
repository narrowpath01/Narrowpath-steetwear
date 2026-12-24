import HomeGateway from "@/components/HomeGateway";
import ExploreStorefront from "@/components/ExploreStorefront";

export const revalidate = 60;

interface HomePageProps {
  searchParams: Promise<{ gender?: string; explore?: string }>;
}

export default async function Home({ searchParams }: HomePageProps) {
  const { gender, explore } = await searchParams;
  const activeGender =
    gender?.toLowerCase() === "men"
      ? "men"
      : gender?.toLowerCase() === "women"
      ? "women"
      : null;

  const isExploreQuery =
    explore === "1" || explore?.toLowerCase() === "true" || Boolean(activeGender);

  if (isExploreQuery) {
    return <ExploreStorefront initialGender={activeGender ?? "men"} />;
  }

  return (
    <main className="h-[100dvh] bg-[#F6CE3E] text-[#171717] overflow-hidden">
      <h1 className="sr-only">Narrow Path | Premium Streetwear Collection</h1>
      <HomeGateway />
    </main>
  );
}
