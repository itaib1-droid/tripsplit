import { redirect } from "next/navigation";
import Hero from "@/components/Hero";
import { getPartnershipContext, getUser } from "@/lib/auth";

export default async function LandingPage() {
  const user = await getUser();

  if (user) {
    // Signed in: to the Trip List if paired, else finish pairing.
    const context = await getPartnershipContext();
    redirect(context ? "/trips" : "/pair");
  }

  return <Hero />;
}
