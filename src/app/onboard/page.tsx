import { redirect } from "next/navigation";

// The old step-by-step onboarding now lives in the studio's New design window.
export default function Onboard() {
  redirect("/studio?new=1");
}
