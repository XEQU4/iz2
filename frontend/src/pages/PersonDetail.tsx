import { ArrowLeftIcon, ArrowRightIcon, FileTextIcon } from "lucide-react";
import { useI18n } from "../i18n";
import { Link, useParams } from "react-router-dom";
import { useApi } from "../lib/api";
import { formatCount, formatDate, formatMoney } from "../lib/utils";
import { LEVEL_LABELS, SIGNAL_LABELS } from "../lib/evidenceLabels";
import {
  companyNameParts,
  shortRegion,
  titleCase,
  legalFormLabel,
} from "../lib/names";
import type {
  PersonCompanyCard,
  PersonDetail as Person,
  RelatedSupplier,
  SharedCustomer,
} from "../lib/types";
import { EntityState } from "./Companies";
import { RoleSection } from "./CompanyDetail";
import { RelatedGroups } from "./EntityEvidence";
import { ObservedWindow } from "../components/ObservedWindow";
import "./entities.css";
import { InfoTip, Monogram } from "../components/design/DirectoryKit";
import { BorderGlowLink } from "../components/design/BorderGlowLink";
import {
  EmptyLine,
  ProfileNote,
  ProfileSection,
  SectionNav,
} from "./ProfileKit";

function roleName(
  roles: PersonCompanyCard["roles"],
  t: (message: string) => string,
) {
  return roles
    .map((role) => (role === "owner" ? t("Owner") : t("Director")))
    .join(" · ");
}

/** A company behind the person's roles: a whole-card link with a glow. */
function CompanyCard({ company }: { company: PersonCompanyCard }) {
  const { t } = useI18n();
  const { form, display } = companyNameParts(company.name);
  return (
    <BorderGlowLink
      className="profile-company-card"
      to={`/companies/${company.id}`}
    >
      <span className="profile-company-top">
        <Monogram name={display} organisation={company.name} />
        <span className="profile-company-name">
          <strong className="dir-clamp" title={company.name}>
            {display}
          </strong>
          <span className="profile-tags">
            {form && <span className="dir-form">{legalFormLabel(form)}</span>}
            <span className="dir-mono">
              {t("BIN")} {company.bin}
            </span>
          </span>
        </span>
      </span>
      <span className="profile-company-facts">
        <span
          className={`dir-badge ${company.is_current ? "dir-badge--success" : "dir-badge--neutral"}`}
          title={
            company.is_current
              ? t("Observed as current")
              : t("Observed as inactive")
          }
        >
          {roleName(company.roles, t)}
          {company.is_current ? "" : ` · ${t("earlier")}`}
        </span>
        {(company.start_date || company.end_date) && (
          <span
            className="profile-company-dates"
            title={t("Role dates from the source")}
          >
            {company.start_date && company.end_date
              ? `${formatDate(company.start_date)} – ${formatDate(company.end_date)}`
              : company.start_date
                ? t("since {date}", { date: formatDate(company.start_date) })
                : t("until {date}", { date: formatDate(company.end_date) })}
          </span>
        )}
        <ObservedWindow window={company} tip={false} />
        {company.region && (
          <span className="profile-region" title={company.region}>
            {shortRegion(company.region)}
          </span>
        )}
        <span className="profile-company-contracts">
          <FileTextIcon aria-hidden="true" />
          {t("{count} supplier contracts", {
            count: formatCount(company.supplier_contract_count),
          })}
        </span>
      </span>
      <ArrowRightIcon className="profile-company-arrow" aria-hidden="true" />
    </BorderGlowLink>
  );
}

/** Another member of a saved group: its strongest direct evidence to this person's companies. */
function RelatedSupplierCard({
  supplier,
  companies,
}: {
  supplier: RelatedSupplier;
  companies: Map<number, string>;
}) {
  const { t } = useI18n();
  const { form, display } = companyNameParts(
    supplier.name || t("Company #{id}", { id: supplier.id }),
  );
  const via = supplier.via_company_id
    ? companies.get(supplier.via_company_id)
    : undefined;
  return (
    <BorderGlowLink
      className="profile-company-card"
      to={`/companies/${supplier.id}`}
    >
      <span className="profile-company-top">
        <Monogram name={display} organisation={supplier.name} />
        <span className="profile-company-name">
          <strong className="dir-clamp" title={supplier.name}>
            {display}
          </strong>
          <span className="profile-tags">
            {form && <span className="dir-form">{legalFormLabel(form)}</span>}
            {supplier.bin && (
              <span className="dir-mono">
                {t("BIN")} {supplier.bin}
              </span>
            )}
          </span>
        </span>
      </span>
      <span className="profile-company-facts">
        {supplier.strength ? (
          <span className="profile-strength" data-strength={supplier.strength}>
            {t(LEVEL_LABELS[supplier.strength])}
          </span>
        ) : (
          <span className="profile-strength">
            {t("Through other group members")}
          </span>
        )}
        {!!supplier.signals.length && (
          <span className="profile-company-contracts">
            {supplier.signals
              .map((signal) => t(SIGNAL_LABELS[signal]))
              .join(" · ")}
          </span>
        )}
      </span>
      {(via || supplier.groups.length > 1) && (
        <span className="profile-company-via">
          {via &&
            t("with {company}", { company: companyNameParts(via).display })}
          {via && supplier.groups.length > 1 ? " · " : ""}
          {supplier.groups.length > 1 &&
            t("{count} groups", { count: supplier.groups.length })}
        </span>
      )}
      <ArrowRightIcon className="profile-company-arrow" aria-hidden="true" />
    </BorderGlowLink>
  );
}

function SharedCustomers({
  customers,
  count,
}: {
  customers: SharedCustomer[];
  count: number;
}) {
  const { t } = useI18n();
  return (
    <ProfileSection
      id="shared-customers"
      title={t("Shared customers")}
      label={t("Shared customers")}
      count={formatCount(count)}
      tip={t(
        "Customers that signed contracts with at least two of this person’s companies. Each contract is counted once by its current version. Buying from several suppliers is ordinary procurement and is not evidence of a relationship.",
      )}
    >
      {customers.length ? (
        <div className="table-scroll profile-table">
          <table className="data-table entity-table profile-customer-table">
            <thead>
              <tr>
                <th scope="col">{t("Customer")}</th>
                <th scope="col">{t("Companies")}</th>
                <th scope="col">{t("Contracts")}</th>
                <th scope="col">{t("Amount")}</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id}>
                  <td data-label={t("Customer")}>
                    <Link
                      className="entity-inline-link"
                      to={`/companies/${customer.id}`}
                      title={customer.name}
                    >
                      {companyNameParts(customer.name).display}
                    </Link>
                    {customer.bin && (
                      <span className="entity-subline">
                        {t("BIN")} {customer.bin}
                      </span>
                    )}
                  </td>
                  <td className="entity-mono" data-label={t("Companies")}>
                    {formatCount(customer.supplier_count)}
                  </td>
                  <td className="entity-mono" data-label={t("Contracts")}>
                    {formatCount(customer.contracts)}
                  </td>
                  <td className="entity-mono" data-label={t("Amount")}>
                    {formatMoney(customer.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyLine>
          {t("No customer bought from two or more of these companies.")}
        </EmptyLine>
      )}
      {count > customers.length && (
        <EmptyLine>
          {t("Showing {shown} of {count}, largest first.", {
            shown: customers.length,
            count,
          })}
        </EmptyLine>
      )}
    </ProfileSection>
  );
}

export function PersonDetail() {
  const { t } = useI18n();
  const { id = "" } = useParams();
  const validId = /^[1-9]\d*$/.test(id);
  const {
    data: person,
    loading,
    error,
    reload,
  } = useApi<Person>(validId ? `people/${id}/` : null);
  if (!validId || loading || error || !person)
    return (
      <div className="entity-page dir-page dir-detail profile-page">
        <Link className="breadcrumb" to="/people">
          <ArrowLeftIcon /> {t("People")}
        </Link>
        <section className="panel">
          <EntityState
            loading={loading}
            error={
              error || (!validId ? t("This person link is invalid.") : null)
            }
            empty={!loading && !error && !person}
            onRetry={reload}
            emptyTitle={t("Identity not available")}
            emptyText={t("This saved identity record could not be found.")}
          />
        </section>
      </div>
    );
  const verified = person.identity_status === "identifier_verified";
  const name = person.full_name || t("Unnamed identity");
  const companies = person.companies;
  const roleChips = (companies ?? []).filter((company) => company.is_current);
  const shownChips = (roleChips.length ? roleChips : (companies ?? [])).slice(
    0,
    3,
  );
  const hiddenChips =
    (roleChips.length ? roleChips.length : (companies?.length ?? 0)) -
    shownChips.length;
  const namesakes = person.same_name_count ?? 0;
  const pending = person.pending_match_count ?? 0;
  const related = person.related_suppliers;
  const customers = person.shared_customers;
  const companyNames = new Map(
    (companies ?? []).map((company) => [company.id, company.name]),
  );
  // Nothing related at all: one quiet line instead of three empty sections.
  const nothingRelated =
    !!related &&
    !!customers &&
    !related.length &&
    !customers.length &&
    (person.related_group_count ?? -1) === 0;
  const sections = [
    ...(companies ? [{ id: "companies", title: t("Companies") }] : []),
    ...(related
      ? [{ id: "related-suppliers", title: t("Related suppliers") }]
      : []),
    ...(customers
      ? [{ id: "shared-customers", title: t("Shared customers") }]
      : []),
    { id: "related-groups", title: t("Groups") },
    { id: "directorships", title: t("Role records") },
  ];
  return (
    <div className="entity-page dir-page dir-detail profile-page">
      <Link className="breadcrumb" to="/people">
        <ArrowLeftIcon /> {t("People")}
      </Link>
      <header className="profile-head">
        <Monogram name={titleCase(name)} round />
        <div className="profile-head-text">
          <h1 title={name}>{titleCase(name)}</h1>
          <div className="profile-tags">
            <span
              className={`dir-badge ${verified ? "dir-badge--success" : "dir-badge--neutral"}`}
            >
              {verified ? t("Identity confirmed") : t("Identity not verified")}
            </span>
            <InfoTip
              label={t("About identity evidence")}
              text={
                verified
                  ? t(
                      "The saved identity has identifier evidence. Each company role still needs its own source and applicable dates.",
                    )
                  : t(
                      "Identity remains unverified. The recorded name alone does not confirm an identity or a relationship between companies.",
                    )
              }
            />
          </div>
          {!!shownChips.length && (
            <ul className="profile-role-chips" aria-label={t("Roles")}>
              {shownChips.map((company) => (
                <li key={company.id}>
                  <Link to={`/companies/${company.id}`} title={company.name}>
                    <span>{roleName(company.roles, t)}</span>
                    <span className="profile-role-chip-name">
                      {companyNameParts(company.name).display}
                    </span>
                  </Link>
                </li>
              ))}
              {hiddenChips > 0 && (
                <li className="profile-role-more">
                  {t("+{count} more", { count: hiddenChips })}
                </li>
              )}
            </ul>
          )}
        </div>
      </header>
      {(namesakes > 0 || pending > 0) && (
        <p className="profile-namesakes">
          {namesakes > 0 && (
            <span>
              {t("Other records with this exact name")}:{" "}
              <strong>{formatCount(namesakes)}</strong>
            </span>
          )}
          {pending > 0 && (
            <span>
              {t("Candidate matches awaiting review")}:{" "}
              <strong>{formatCount(pending)}</strong>
            </span>
          )}
          {namesakes > 0 && (
            <Link
              className="entity-inline-link"
              to={`/people?roles=all&is_verified=all&search=${encodeURIComponent(person.full_name)}`}
            >
              {t("Compare name search results")}
            </Link>
          )}
          <InfoTip
            label={t("Why can the same name appear more than once?")}
            text={t(
              "Different source records, companies or historical roles can carry the same name. IZ2 keeps these identities separate until identifier evidence supports a match. Name search may also include partial matches. Counts are records, not a count of distinct people.",
            )}
          />
        </p>
      )}
      <SectionNav label={t("Person sections")} sections={sections} />
      {companies && (
        <ProfileSection
          id="companies"
          title={t("Companies")}
          count={formatCount(person.company_count ?? companies.length)}
          tip={t(
            "Companies behind the saved roles, current roles first. A role record describes a company connection; it does not establish wrongdoing.",
          )}
        >
          {companies.length ? (
            <div className="profile-company-grid">
              {companies.map((company) => (
                <CompanyCard key={company.id} company={company} />
              ))}
            </div>
          ) : (
            <EmptyLine>{t("No company roles saved")}</EmptyLine>
          )}
          {(person.company_count ?? 0) > companies.length && (
            <EmptyLine>
              {t("Showing {shown} of {count}; see role records below.", {
                shown: companies.length,
                count: person.company_count ?? 0,
              })}
            </EmptyLine>
          )}
        </ProfileSection>
      )}
      {nothingRelated && (
        <p className="profile-empty-related" id="related-suppliers">
          {/* Anchors keep the section tabs working. */}
          <span id="shared-customers" />
          <span id="related-groups" />
          {t("No related suppliers, shared customers or groups.")}
          <InfoTip
            label={t("About this section")}
            text={t(
              "No saved group links these companies to other suppliers, and no customer bought from two or more of them. A name alone does not connect companies.",
            )}
          />
        </p>
      )}
      {related && !nothingRelated && (
        <ProfileSection
          id="related-suppliers"
          title={t("Related suppliers")}
          label={t("Related suppliers")}
          count={formatCount(person.related_supplier_count ?? related.length)}
          tip={t(
            "Other companies in active saved groups with this person’s companies, strongest evidence first. The level comes from saved evidence between the pair; it is not a score or a finding.",
          )}
        >
          {related.length ? (
            <div className="profile-company-grid">
              {related.map((supplier) => (
                <RelatedSupplierCard
                  key={supplier.id}
                  supplier={supplier}
                  companies={companyNames}
                />
              ))}
            </div>
          ) : (
            <EmptyLine>
              {t(
                "No saved group links these companies to other suppliers. A name alone does not connect companies.",
              )}
            </EmptyLine>
          )}
          {(person.related_supplier_count ?? 0) > related.length && (
            <EmptyLine>
              {t("Showing {shown} of {count}; see the groups below.", {
                shown: related.length,
                count: person.related_supplier_count ?? 0,
              })}
            </EmptyLine>
          )}
        </ProfileSection>
      )}
      {customers && !nothingRelated && (
        <SharedCustomers
          customers={customers}
          count={person.shared_customer_count ?? customers.length}
        />
      )}
      {!nothingRelated && <RelatedGroups key={`person-${id}`} personId={id} />}
      <RoleSection kind="directorships" personId={id} />
      <RoleSection kind="ownerships" personId={id} />
      <details className="profile-meta">
        <summary>{t("Record metadata")}</summary>
        <p>
          {t("Saved identity #")}
          {person.id}
        </p>
      </details>
      <ProfileNote
        moreLabel={t("What is not covered")}
        more={
          <>
            {t(
              "The current collectors do not establish ownership or provide verified personal tax-debt, court, bankruptcy or restricted-participant history. Missing history does not establish a clean record.",
            )}{" "}
            {t(
              "Company KGD checks are on the company pages. They do not describe this person’s personal debt.",
            )}
          </>
        }
      >
        {t(
          "Roles describe company connections, not wrongdoing. Company tax arrears are not this person’s personal debt.",
        )}
      </ProfileNote>
    </div>
  );
}
