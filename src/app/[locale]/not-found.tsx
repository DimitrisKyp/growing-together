import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

// Shown for "doesn't exist" and "not allowed" alike, so nobody learns that a secret event exists.
export default function NotFound() {
  const t = useTranslations("NotFound");

  return (
    <>
      <h1 className="text-4xl font-bold">{t("title")}</h1>
      <p className="mt-4 text-lg text-muted">{t("text")}</p>
      <Link href="/" className="mt-8 inline-flex min-h-11 items-center rounded-lg bg-accent px-5 font-bold text-on-accent">
        {t("back")}
      </Link>
    </>
  );
}
