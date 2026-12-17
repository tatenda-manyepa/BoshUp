import { redirect } from "next/navigation";

// Sign-up now lives on the landing page. Old links to /signup land there.
export default function SignupPage() {
  redirect("/?auth=signup");
}
