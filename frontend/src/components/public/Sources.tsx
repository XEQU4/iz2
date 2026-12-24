import {
  ArrowUpRightIcon,
  Building2Icon,
  FileTextIcon,
  LandmarkIcon,
  ShieldCheckIcon,
  type LucideIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { Outside } from "./PublicPage";

const SOURCES: {
  name: string;
  text: string;
  domain: string;
  url: string;
  icon: LucideIcon;
}[] = [
  {
    name: "Public procurement portal",
    text: "Contracts, suppliers and customers",
    domain: "goszakup.gov.kz",
    url: "https://goszakup.gov.kz",
    icon: FileTextIcon,
  },
  {
    name: "Register of unscrupulous participants",
    text: "Whether a company is listed",
    domain: "old.goszakup.gov.kz",
    url: "https://old.goszakup.gov.kz/ru/registry/rnu",
    icon: ShieldCheckIcon,
  },
  {
    name: "Adata",
    text: "Company details",
    domain: "pk.adata.kz",
    url: "https://pk.adata.kz",
    icon: Building2Icon,
  },
  {
    name: "State Revenue Committee",
    text: "Registration, tax debt and status lists",
    domain: "portal.kgd.gov.kz",
    url: "https://portal.kgd.gov.kz",
    icon: LandmarkIcon,
  },
];

/** The open sources IZ2 reads, as links. */
export function Sources() {
  useI18n();
  return (
    <ul className="lp-sources">
      {SOURCES.map(({ name, text, domain, url, icon: Icon }) => (
        <li key={domain}>
          <Outside href={url}>
            <span className="lp-tile">
              <Icon aria-hidden="true" />
            </span>
            <span className="lp-source-name">
              <strong>{t(name)}</strong>
              <span>{t(text)}</span>
            </span>
            <span className="lp-source-domain">
              {domain}
              <ArrowUpRightIcon aria-hidden="true" />
            </span>
          </Outside>
        </li>
      ))}
    </ul>
  );
}
