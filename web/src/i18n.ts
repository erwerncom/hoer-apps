import de from "../i18n/de.json";
import en from "../i18n/en.json";

export type Strings = typeof de;

export function pickStrings(lang: string | undefined): Strings {
  return (lang ?? "").toLowerCase().startsWith("de") ? de : en;
}
