import { redirect } from "next/navigation";
import Hero from "@/components/Hero";
import { getTripContext, getUser } from "@/lib/auth";

export default async function LandingPage() {
  const user = await getUser();

  if (user) {
    // Section 5: once authenticated, land on the app itself.
    const context = await getTripContext();
    redirect(context ? "/home" : "/setup");
  }

  return <Hero />;
}
