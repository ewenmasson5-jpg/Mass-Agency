import { redirect } from "next/navigation";
import { getCurrent } from "@/lib/auth";

export default async function Home() {
  const { profile } = await getCurrent();
  redirect(profile.role === "admin" ? "/planning" : "/mes-shifts");
}
