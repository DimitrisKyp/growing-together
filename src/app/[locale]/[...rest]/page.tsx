import { notFound } from "next/navigation";

// Catches unknown addresses, so they get our translated not-found page instead of the default one.
export default function UnknownPage() {
  notFound();
}
