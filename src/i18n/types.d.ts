import type messages from "../../messages/en.json";
import type { Locale } from "./routing";

// Makes t("...") accept only keys that exist in en.json.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
