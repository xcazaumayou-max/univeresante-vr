import { redirect } from "next/navigation";

export default function LegacyAuthRedirectPage() {
  redirect("/login");
}
