import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    // Fixed, so the server and the browser format a date the same way. Later: the user's own timezone.
    timeZone: "Europe/Athens",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
