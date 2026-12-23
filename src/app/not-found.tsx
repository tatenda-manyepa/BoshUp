import Link from "next/link";
import { Problem } from "@/components/problem";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <Problem title="We can't find that page" actions={<Link className="btn-primary" href="/">Go to BoshUp!</Link>}>
        The link may be old or mistyped. If a business sent it to you, ask them for a new one.
      </Problem>
    </main>
  );
}
