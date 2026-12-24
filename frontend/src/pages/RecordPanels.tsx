import { ArrowUpRightIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Monogram } from "../components/design/DirectoryKit";
import {
  PanelFacts,
  PanelList,
  PanelSection,
} from "../components/design/RecordPanel";
import { useI18n } from "../i18n";
import { formatDate, formatMoney, safeHttpUrl, useApi } from "../lib/api";
import { clusterCompanyTitle } from "../lib/clusterDirectory";
import {
  cleanName,
  companyNameParts,
  legalFormLabel,
  METHOD_LABELS,
  procurementMethod,
  shortRegion,
  titleCase,
} from "../lib/names";
import type {
  Cluster,
  Company,
  CompanyDetail as CompanyRecord,
  Contract,
  ContractDetail,
  Directorship,
  Paginated,
  Person,
} from "../lib/types";
import { formatCompactMoney, formatCount } from "../lib/utils";
import { EntityState } from "./Companies";
import { companyCheckStates } from "./CompanyDetail";

function Source({
  url,
  children,
}: {
  url?: string | null;
  children: ReactNode;
}) {
  const safe = safeHttpUrl(url);
  return safe ? (
    <a
      className="rp-source"
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <ArrowUpRightIcon aria-hidden="true" />
    </a>
  ) : null;
}

function Waiting({
  loading,
  error,
  reload,
}: {
  loading: boolean;
  error: Error | null;
  reload: () => void;
}) {
  return (
    <EntityState
      loading={loading}
      error={error}
      empty={false}
      onRetry={reload}
    />
  );
}

function Groups({ query, empty }: { query: string; empty: string }) {
  const { t } = useI18n();
  const groups = useApi<Paginated<Cluster>>(`clusters/?${query}&page_size=3`);
  return (
    <PanelSection title={t("Relationship groups")} count={groups.data?.count}>
      <PanelList
        loading={groups.loading}
        empty={empty}
        items={(groups.data?.results ?? []).map((group) => ({
          key: group.uuid,
          name: clusterCompanyTitle(group),
          to: `/clusters/${group.uuid}`,
          note: t(
            group.company_count === 1 ? "{count} company" : "{count} companies",
            { count: group.company_count },
          ),
        }))}
      />
    </PanelSection>
  );
}

/** A company: who it is, its numbers, checks, directors, contracts, groups. */
export function CompanyPanel({ id, row }: { id: number; row?: Company }) {
  const { t } = useI18n();
  const record = useApi<CompanyRecord>(`companies/${id}/`);
  const directors = useApi<Paginated<Directorship>>(
    `directorships/?company_id=${id}&is_current=true&page_size=3`,
  );
  const contracts = useApi<Paginated<Contract>>(
    `contracts/?supplier_id=${id}&page_size=3`,
  );
  const company = record.data ?? row;
  if (!company) return <Waiting {...record} />;
  const source = company.name || t("Unnamed company");
  const { form, display } = companyNameParts(source);
  const summary = record.data?.summary;
  const checks = record.data ? companyCheckStates(record.data, t) : [];
  return (
    <>
      <div className="rp-head">
        <Monogram name={display} organisation={source} />
        <div>
          <h2 title={source}>{display}</h2>
          <p>
            {form && <span>{legalFormLabel(form)}</span>}
            <span>
              {t("BIN")} {company.bin || t("not recorded")}
            </span>
            {company.region && <span>{shortRegion(company.region)}</span>}
          </p>
        </div>
      </div>
      {summary && (
        <dl className="rp-figures">
          <div>
            <dt>
              {t("{count} as supplier", {
                count: formatCount(summary.supplier_count),
              })}
            </dt>
            <dd title={formatMoney(summary.supplier_total)}>
              {formatCompactMoney(summary.supplier_total)} ₸
            </dd>
          </div>
          {summary.customer_count > 0 && (
            <div>
              <dt>
                {t("{count} as customer", {
                  count: formatCount(summary.customer_count),
                })}
              </dt>
              <dd title={formatMoney(summary.customer_total)}>
                {formatCompactMoney(summary.customer_total)} ₸
              </dd>
            </div>
          )}
          <div>
            <dt>{t("Relationship groups")}</dt>
            <dd>{formatCount(summary.related_group_count)}</dd>
          </div>
        </dl>
      )}
      <PanelSection title={t("Checks")}>
        {record.data ? (
          <PanelFacts
            rows={checks.map(({ name, state, tone }) => [
              name,
              <span className="rp-tone" data-tone={tone}>
                {state}
              </span>,
            ])}
          />
        ) : (
          <p className="rp-quiet">
            {record.error ? t(record.error.message) : t("Loading…")}
          </p>
        )}
      </PanelSection>
      <PanelSection title={t("Current directors")}>
        <PanelList
          loading={directors.loading}
          empty={t("No current director saved")}
          items={(directors.data?.results ?? []).map((role) => {
            const name = role.person?.full_name || role.observed_name;
            return {
              key: role.id,
              name: name ? titleCase(name) : t("Not recorded"),
              title: name,
              to: role.person ? `/people/${role.person.id}` : undefined,
              note: role.identity_verified
                ? t("Verified identity")
                : t("Unverified identity"),
            };
          })}
        />
      </PanelSection>
      <PanelSection title={t("Latest contracts")} count={contracts.data?.count}>
        <PanelList
          loading={contracts.loading}
          empty={t("No supplier contracts saved")}
          items={(contracts.data?.results ?? []).map((contract) => ({
            key: contract.id,
            name: contractName(contract, t),
            title: contract.customer?.name || contract.customer_name,
            note:
              formatDate(contract.contract_date) +
              " · " +
              (cleanName(
                contract.customer?.name || contract.customer_name || "",
              ) || t("Customer not recorded")),
            value: formatCompactMoney(contract.amount) + " ₸",
            to: `/contracts?supplier_id=${id}&open=${contract.id}`,
          }))}
        />
      </PanelSection>
      <Groups query={`company_id=${id}`} empty={t("Not in a saved group")} />
    </>
  );
}

/** A person: saved roles, then the groups their companies are in. */
export function PersonPanel({ id, row }: { id: number; row?: Person }) {
  const { t } = useI18n();
  const record = useApi<Person>(row ? null : `people/${id}/`);
  const roles = useApi<Paginated<Directorship>>(
    `directorships/?person_id=${id}&page_size=6`,
  );
  const person = row ?? record.data;
  if (!person) return <Waiting {...record} />;
  const saved = person.full_name || t("Unnamed identity");
  const verified = person.identity_status === "identifier_verified";
  return (
    <>
      <div className="rp-head">
        <Monogram name={titleCase(saved)} round />
        <div>
          <h2 title={saved}>{titleCase(saved)}</h2>
          <p>
            <span
              className="rp-tone"
              data-tone={verified ? "success" : "caution"}
            >
              {verified ? t("Identifier verified") : t("Unverified identity")}
            </span>
          </p>
        </div>
      </div>
      <PanelSection title={t("Directorship records")} count={roles.data?.count}>
        <PanelList
          loading={roles.loading}
          empty={t("No directorship records saved")}
          items={(roles.data?.results ?? []).map((role) => ({
            key: role.id,
            name: cleanName(role.company.name),
            title: role.company.name,
            to: `/companies/${role.company.id}`,
            note: [
              role.is_current
                ? t("Observed as current")
                : t("Observed as inactive"),
              role.company.region && shortRegion(role.company.region),
            ]
              .filter(Boolean)
              .join(" · "),
          }))}
        />
      </PanelSection>
      <Groups
        query={`person_id=${id}`}
        empty={
          verified
            ? t("Not in a saved group")
            : t("Unverified names do not connect companies")
        }
      />
    </>
  );
}

/** What a contract is about; older records kept only the method in the title. */
export function contractName(
  contract: Contract,
  t: (message: string) => string,
): string {
  const text = contract.subject || contract.title || "";
  return text && (contract.subject || !procurementMethod(text))
    ? cleanName(text)
    : t("Subject not loaded yet");
}

/** The registry method in the interface language, or the saved text. */
export function contractMethod(
  contract: Contract,
  t: (message: string) => string,
): string {
  const text = contract.procurement_method || contract.title || "";
  const method = procurementMethod(text);
  return method ? t(METHOD_LABELS[method]) : contract.procurement_method || "";
}

/** A contract in full: sum, parties, numbers, history, lines and the source. */
export function ContractPanel({ id, row }: { id: number; row?: Contract }) {
  const { t } = useI18n();
  const record = useApi<ContractDetail>(`contracts/${id}/`);
  const contract = record.data?.supplier ? record.data : row;
  if (!contract) return <Waiting {...record} />;
  const versions = record.data?.versions ?? [];
  const lines = record.data?.items ?? [];
  const amendments = contract.amendment_count ?? 0;
  const party = (company: Company | null, name: string) => {
    const text = company?.name || name;
    return {
      key: company?.id ?? text,
      name: text ? companyNameParts(text).display : t("not recorded"),
      title: text,
      to: company ? `/companies/${company.id}` : undefined,
    };
  };
  return (
    <>
      <div className="rp-head">
        <div>
          <h2 title={contract.subject || contract.title}>
            {contractName(contract, t)}
          </h2>
          <p>
            {contractMethod(contract, t) && (
              <span title={contract.procurement_method || contract.title}>
                {contractMethod(contract, t)}
              </span>
            )}
            <span>{formatDate(contract.contract_date)}</span>
          </p>
        </div>
      </div>
      <p className="rp-sum">
        {formatMoney(contract.family_amount ?? contract.amount)}
        {amendments > 0 && (
          <small>
            {t("The amount is the total after the latest amendment.")}
          </small>
        )}
      </p>
      <PanelSection title={t("Parties")}>
        <PanelList
          loading={false}
          empty=""
          items={[
            {
              ...party(contract.supplier, ""),
              key: "supplier",
              note: t("Supplier"),
            },
            {
              ...party(contract.customer, contract.customer_name),
              key: "customer",
              note: t("Customer"),
            },
          ]}
        />
      </PanelSection>
      {versions.length > 1 && (
        <PanelSection title={t("Contract history")}>
          <PanelList
            loading={false}
            empty=""
            items={versions.map((version) => ({
              key: version.id,
              name: t(
                version.kind === "amendment"
                  ? "Amendment {number}"
                  : "Main contract {number}",
                { number: version.contract_number },
              ),
              note:
                formatDate(version.contract_date) +
                (version.is_current_version ? " · " + t("current total") : ""),
              value: formatMoney(version.amount),
            }))}
          />
          <p className="rp-quiet">
            {t(
              "Each amendment states the full contract amount after it; amounts are not added up.",
            )}
          </p>
        </PanelSection>
      )}
      {!!lines.length && (
        <PanelSection title={t("Subject lines")} count={lines.length}>
          <PanelList
            loading={false}
            empty=""
            items={lines.slice(0, 20).map((item) => ({
              key: item.position,
              name: item.name,
              note: item.quantity
                ? `${Number(item.quantity).toLocaleString()} ${item.unit}`
                : undefined,
              value: item.amount ? formatMoney(item.amount) : undefined,
            }))}
          />
          {lines.length > 20 && (
            <p className="rp-quiet">
              {t("and {count} more lines", { count: lines.length - 20 })}
            </p>
          )}
        </PanelSection>
      )}
      <PanelSection title={t("Record details")}>
        <PanelFacts
          rows={[
            [
              t("Contract number"),
              contract.contract_number || t("not recorded"),
            ],
            [t("Tender ID"), contract.tender_id || t("not recorded")],
            [t("Winner flag"), contract.winner ? t("Yes") : t("No")],
            [
              t("Retrieved"),
              contract.source_observed_at &&
                formatDate(contract.source_observed_at),
            ],
            [
              t("Observation"),
              contract.source_observation_id
                ? "№ " + contract.source_observation_id
                : t("No linked source observation"),
            ],
          ]}
        />
        {!contract.details_loaded && (
          <p className="rp-quiet">
            {t(
              "The subject has not been read from the contract card yet; the list shows the procurement method.",
            )}
          </p>
        )}
      </PanelSection>
      <Source url={contract.source_url}>{t("Procurement source")}</Source>
    </>
  );
}
