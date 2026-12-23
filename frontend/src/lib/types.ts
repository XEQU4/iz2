export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Company {
  id: number;
  bin: string;
  name: string;
  is_supplier: boolean;
  is_customer: boolean;
  region: string;
  city: string;
  legacy_risk_score: number;
  legacy_score_interpretation: string;
  /** Directory rows only: read-only summaries of saved records. */
  contracts?: {
    supplier_count: number;
    supplier_total: string;
    customer_count: number;
  };
  related_group_count?: number;
  /** Only positive saved findings; unchecked states never appear. */
  findings?: ("register" | "kgd_list" | "tax_arrears")[];
}

export interface KgdSavedResult {
  observation_id: number;
  observed_at: string;
  parser_version: string;
  stale: boolean;
  taxpayer_type?: string;
  taxpayer_name?: string;
  registration_begin?: string | null;
  registration_end?: string | null;
  total_arrears?: string;
  tax_arrears?: string;
  pension_arrears?: string;
  social_arrears?: string;
  health_insurance_arrears?: string;
  reporting_dates?: string[];
}

export interface KgdSummary {
  source: string;
  status: "success" | "not_found" | "unavailable" | "invalid" | "not_checked";
  latest_observation_id: number | null;
  latest_observed_at: string | null;
  source_url: string;
  last_successful: KgdSavedResult | null;
}

export interface RegisterEntry {
  customer_name: string;
  decision_number: string;
  decision_date: string | null;
  included_at: string | null;
}

export interface RegisterCheck {
  status: "listed" | "not_listed" | "not_checked" | "unavailable" | "invalid";
  checked_on: string | null;
  latest_attempt_status: string;
  entries: RegisterEntry[];
  source_url: string;
}

export interface StatusListEntry {
  category:
    | "false_enterprise"
    | "registration_invalid"
    | "reregistration_invalid"
    | "inactive"
    | "bankrupt";
  report_date: string | null;
  act_number: string;
  act_date: string | null;
}

export interface StatusListCheck {
  status: "listed" | "not_listed" | "not_checked" | "unavailable" | "invalid";
  checked_on: string | null;
  latest_attempt_status: string;
  entries: StatusListEntry[];
  source_url: string;
}

/** Staff-only contacts of one company (GET companies/<id>/contacts/). */
export interface CompanyContacts {
  id: number;
  phone: string;
  email: string;
}

export interface CompanyDetail extends Company {
  field_evidence: FieldEvidence[];
  oked: string;
  company_status: string;
  registration_date: string | null;
  address: string;
  description: string;
  resident_status: string;
  company_size: string;
  kopf: string;
  economic_sector: string;
  website: string | null;
  created_at: string;
  updated_at: string;
  adata_updated_at: string | null;
  kgd_checks: KgdSummary[];
  /** Absent in responses from servers older than the register integration. */
  register_check?: RegisterCheck;
  /** Absent in responses from servers older than the KGD list integration. */
  status_list_check?: StatusListCheck;
  /** Saved-record totals for the profile head; absent from older servers. */
  summary?: CompanyProfileSummary;
}

export interface CompanyProfileSummary {
  supplier_count: number;
  supplier_total: string;
  customer_count: number;
  customer_total: string;
  related_group_count: number;
  current_director_count: number;
  director_count: number;
}

export interface FieldEvidence {
  field: string;
  source: string | null;
  status: "source_backed" | "legacy" | "unconfirmed";
  observed_at: string | null;
  url: string | null;
}

export interface PersonDetail extends Person {
  same_name_count: number;
  pending_match_count: number;
  /** Companies behind the saved roles (capped); absent from older servers. */
  companies?: PersonCompanyCard[];
  company_count?: number;
  related_group_count?: number;
  /** Other members of active saved groups with these companies; absent from older servers. */
  related_suppliers?: RelatedSupplier[];
  related_supplier_count?: number;
  /** Customers of at least two of these companies; ordinary procurement, not evidence. */
  shared_customers?: SharedCustomer[];
  shared_customer_count?: number;
}

export interface RelatedSupplier {
  id: number;
  name: string;
  bin: string;
  groups: { uuid: string; level: StrengthLevel | null }[];
  /** Strongest direct evidence to one of the person's companies; null when linked only through others. */
  strength: StrengthLevel | null;
  signals: StrengthSignal[];
  via_company_id: number | null;
}

export interface SharedCustomer {
  id: number;
  name: string;
  bin: string;
  supplier_count: number;
  contracts: number;
  amount: string;
}

export interface PersonCompanyCard extends ObservedWindowFields {
  id: number;
  name: string;
  bin: string;
  region: string;
  roles: ("director" | "owner")[];
  is_current: boolean;
  supplier_contract_count: number;
  /** Role dates only when the source gives them. */
  start_date?: string | null;
  end_date?: string | null;
}

export interface Person {
  id: number;
  full_name: string;
  is_verified: boolean;
  identity_status: "identifier_verified" | "unverified";
  history_status: string;
  role_context?: {
    has_current_role: boolean;
    company_count: number;
    role_count?: number;
    related_group_count?: number;
    companies: {
      id: number;
      name: string;
      roles?: ("director" | "owner")[];
      region?: string;
    }[];
  };
}

export interface EntitySourceReference {
  observation_id: number;
  source: string;
  status: string;
  observed_at: string | null;
  parser_version: string;
  url: string | null;
}

/** When the sources showed a role: collection dates, not appointment dates. */
export interface ObservedWindowFields {
  observed_since?: string | null;
  observed_since_basis?: "collection" | "source_record" | null;
  observed_last?: string | null;
  observed_ended?: boolean;
}

export interface Directorship extends ObservedWindowFields {
  id: number;
  company: Company;
  person: Person | null;
  observed_name: string;
  identity_status: string;
  identity_verified: boolean;
  is_current: boolean;
  currently_applicable: boolean | null;
  temporal_status:
    "unknown" | "in_period" | "not_in_period" | "observed_inactive";
  start_date: string | null;
  end_date: string | null;
  observed_from: string | null;
  observed_until: string | null;
  source: string;
  source_reference: EntitySourceReference | null;
}

export interface Ownership extends Directorship {
  share_percent: string | null;
}

export interface Contract {
  id: number;
  contract_number: string;
  contract_gos_id: number | null;
  tender_id: string;
  title: string;
  amount: string;
  contract_date: string | null;
  winner: boolean;
  supplier: Company;
  customer: Company | null;
  customer_name: string;
  customer_bin: string;
  source_url: string | null;
  source_observation_id: number | null;
  source_observed_at?: string | null;
  created_at: string;
  /** Short subject from the contract card; empty until the card is read. */
  subject?: string;
  subject_kk?: string;
  subject_type?: string;
  /** The registry list's procurement method column. */
  procurement_method?: string;
  kind?: "main" | "amendment" | "";
  version?: number;
  family_number?: string;
  details_loaded?: boolean;
  /** Contract total after the latest saved amendment; never a sum of versions. */
  family_amount?: string;
  amendment_count?: number;
}

export interface ContractVersion {
  id: number;
  contract_number: string;
  kind: "main" | "amendment" | "";
  version: number;
  contract_date: string | null;
  amount: string;
  is_current_version: boolean;
  source_url: string | null;
}

export interface ContractItem {
  position: number;
  ktru: string;
  name: string;
  quantity: string | null;
  unit: string;
  unit_price: string | null;
  amount: string | null;
}

export interface ContractDetail extends Contract {
  versions: ContractVersion[];
  items: ContractItem[];
}

export interface ReviewCandidate {
  id: number;
  contact_type: "address" | "phone" | "email";
  value: string;
  signal: "weak";
  limitation: string;
  companies: {
    id: number;
    name: string;
    bin: string;
    region: string;
    city: string;
  }[];
  company_count: number;
  is_active: boolean;
  algorithm_version: string;
  first_seen_at: string;
  updated_at: string;
}

export interface GraphSnapshot {
  id: number;
  version: number;
  graph_hash: string;
  algorithm_version: string;
  state: string;
  as_of: string;
  member_ids: number[];
  changes: Partial<Record<"added_members" | "removed_members", number[]>> &
    Partial<
      Record<
        | "added_nodes"
        | "removed_nodes"
        | "added_edges"
        | "removed_edges"
        | "changed_edges"
        | "changed_nodes",
        string[]
      >
    >;
  previous_id: number | null;
  created_at: string;
}

export type ClusterConnectionType = RelationshipType | "mixed_roles";

export interface ClusterDirectory {
  title: string;
  companies: { id: number; name: string; bin: string }[];
  additional_companies: number;
  reasons: {
    type: ClusterConnectionType;
    label: string;
    company_count: number;
  }[];
  primary_reason: {
    type: ClusterConnectionType;
    label: string;
    company_count: number;
  } | null;
  analysis_status: "not_calculated" | "stale" | "ready";
  analysis_as_of: string | null;
  review_priority: number | null;
  coverage: {
    status: "not_assessed" | "no_checks" | "partial" | "checked";
    checked: number | null;
    total: number;
    as_of: string | null;
  };
  /** Absent in responses from before evidence strength existed. */
  strength?: { level: StrengthLevel | null; counts: StrengthCounts };
}

export type StrengthLevel = "strong" | "medium" | "weak";
export type StrengthSignal =
  "director" | "owner" | "address" | "phone" | "email";
export type StrengthCounts = Record<StrengthLevel, number>;

export interface PairEvidence {
  company_ids: [number, number];
  strength: StrengthLevel;
  signals: StrengthSignal[];
  signal_count: number;
  shared_values: number;
  excluded_values: number;
}

export interface EvidenceStrength {
  level: StrengthLevel | null;
  counts: StrengthCounts;
  total_pairs: number;
  pairs: PairEvidence[];
  limitation: string;
}

export interface Cluster {
  directory?: ClusterDirectory;
  uuid: string;
  name: string;
  is_active: boolean;
  review_priority: number | null;
  company_count: number;
  current_snapshot: GraphSnapshot | null;
  created_at: string;
  updated_at: string;
}

export interface SourceReference {
  source: string;
  observation_id?: number;
  record_id?: number;
  url: string;
  quality?: string;
  observed_at?: string | null;
}

export interface GraphNode {
  id: string;
  /** "customer" appears only in the optional contract layer, never in a saved graph. */
  kind: "company" | "person" | "contact" | "customer";
  name: string;
  bin?: string;
  company_id?: number;
  contact_type?: string;
  identity_verified?: boolean;
}

export type RelationshipType =
  "director" | "owner" | "address" | "phone" | "email";

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: string;
  value: string;
  company_id: number;
  confidence: string;
  valid_from: string | null;
  valid_until: string | null;
  temporal_status: string;
  common_contact?: boolean;
  evidence: SourceReference[];
  limitations: string[];
  /** Contract layer only: contracts, their total and the drawn line width. */
  contracts?: number;
  amount?: string;
  weight?: number;
}

/** Supplier-customer contracts of a group (clusters/<uuid>/contracts/). */
export interface ContractLayer {
  cluster: string;
  version: number | null;
  customers: {
    id: string;
    customer_id: number;
    name: string;
    bin: string;
    member: boolean;
    contracts: number;
    amount: string;
  }[];
  links: {
    id: string;
    source: string;
    target: string;
    supplier_id: number;
    customer_id: number;
    contracts: number;
    amount: string;
  }[];
  totals: {
    customers: number;
    shown_customers: number;
    contracts: number;
    amount: string;
  };
  limitation: string;
}

export interface GraphPayload {
  nodes: GraphNode[];
  links: GraphEdge[];
}

export interface GraphResponse {
  cluster: string;
  version: number | null;
  snapshot_id: number | null;
  graph_hash: string | null;
  state: string;
  historical: boolean;
  graph: GraphPayload;
  evidence_strength?: EvidenceStrength;
}

export interface Lineage {
  source_snapshot_id: number;
  source_cluster: string;
  source_version: number;
  target_snapshot_id: number;
  target_cluster: string;
  target_version: number;
  kind: string;
  shared_member_ids: number[];
}

export interface SnapshotDetail extends GraphSnapshot {
  cluster: string;
  graph: GraphPayload;
  incoming_transitions: Lineage[];
  outgoing_transitions: Lineage[];
}

export interface FindingEvidence {
  kind: string;
  id: string;
  source?: string;
  url: string;
  observed_at?: string | null;
  quality?: string;
}

export interface Finding {
  id: string;
  code: string;
  rule_version: string;
  company_ids: number[];
  evidence: FindingEvidence[];
  statements: string[];
  candidate_contribution: number;
  contribution: number;
  dimension: string;
  limitations: string[];
}

export interface AnalysisMetrics {
  review_priority: number;
  relationship_priority: number;
  financial_priority: number;
  compliance_priority?: number;
  register_listed_companies?: number[];
  kgd_status_listed_companies?: number[];
  register_not_listed?: number;
  register_unknown?: number;
  link_strength: number;
  behavioural_risk: number | null;
  behavioural_status: string;
  company_count: number;
  fresh_arrears_checks: number;
  unknown_current_arrears: number;
  retained_recent_arrears_results: number;
  companies_with_fresh_arrears: number[];
  score_interpretation: string;
  stored_contract_count: number;
  stored_contract_amount: string;
  shared_customer_count: number;
  score_categories: Partial<
    Record<"director" | "owner" | "contacts" | "cross_role", number>
  >;
  score_breakdown: { finding_id: string; points: number }[];
}

export interface AnalysisSnapshot {
  id: number;
  version: number;
  graph_snapshot_id: number;
  graph_version: number;
  analysis_hash: string;
  rules_version: string;
  as_of: string;
  created_at: string;
  metrics: AnalysisMetrics;
  findings: Finding[];
  limitations: string[];
}

export interface ExplanationDocument {
  version: string;
  /** Rendering language; absent on documents saved before translations. */
  language?: string;
  grounding_policy?: string;
  summary: string;
  narrative?: {
    paragraphs: { text: string; finding_ids: string[] }[];
    checks: { text: string; finding_ids: string[] }[];
  };
  findings: {
    finding_id: string;
    title: string;
    fact: string;
    details?: string[];
    meaning: string;
    companies: { id: number; name: string; bin: string }[];
    additional_companies: number;
    notes: string[];
  }[];
  additional_findings: number;
  checks: string[];
  coverage: string[];
  score: {
    value: number;
    items: { finding_id: string; label: string; points: number }[];
    meaning: string;
  };
  conclusion: string;
}

export interface Explanation {
  id: number;
  analysis_id: number;
  text: string;
  language: string;
  provider: string;
  model: string;
  prompt_version: string;
  status: string;
  created_at: string;
  document: ExplanationDocument | null;
  /** The same saved choice rendered from the Russian catalogue, when one exists. */
  translations?: { ru?: ExplanationDocument };
}

export interface AnalysisResponse {
  cluster: string;
  graph_version: number | null;
  status: "not_calculated" | "ready" | "stale";
  historical: boolean;
  analysis: AnalysisSnapshot | null;
  explanation: Explanation | null;
}

export interface SnapshotEvidence {
  id: string;
  kind: string;
  graph_snapshot_id: number;
  graph_edge?: GraphEdge;
  source?: string;
  observation_id?: number;
  contract_id?: number;
  url?: string;
  quality?: string;
  observed_at?: string | null;
  status?: string;
  parser_version?: string;
  company_id?: number | null;
  /** Contract records: public number and subject (null until details load). */
  contract_number?: string;
  contract_subject?: string | null;
}

export interface ViewPayload {
  positions?: Record<string, { x: number; y: number; pinned: boolean }>;
  zoom?: { x: number; y: number; k: number };
  filters?: RelationshipType[];
  selected?: string | null;
  frozen?: boolean;
}

export interface GraphView {
  revision: number;
  payload: ViewPayload | null;
  snapshot_version?: number;
  schema_version?: number;
}

export interface SessionUser {
  id: number | null;
  username: string | null;
  email?: string | null;
  /** False until the emailed link is opened; null when signed out. */
  email_confirmed?: boolean | null;
  role: "anonymous" | "user" | "staff";
}

export interface AccountProfile {
  username: string;
  email: string;
  email_confirmed?: boolean;
  role: "user" | "staff";
  date_joined: string;
}

/** A signed-in session of the current account; `id` is an opaque handle. */
export interface AccountSession {
  id: string;
  device: string;
  signed_in_at: string | null;
  last_active_at: string | null;
  expires_at: string;
  current: boolean;
}

export interface AccountSavedView {
  cluster_uuid: string;
  cluster_name: string;
  cluster_is_active: boolean;
  saved_snapshot_version: number;
  current_snapshot_version: number | null;
  revision: number;
  updated_at: string;
}

export interface AccountRegistration {
  username: string;
  email: string;
  password: string;
  language?: "en" | "ru" | "kk";
}

export interface Capabilities {
  can_save_views: boolean;
  can_start_jobs: boolean;
}

export interface Session {
  user: SessionUser;
  capabilities: Capabilities;
  csrf_token: string;
}

export interface Job {
  job: string;
  kind: "graph" | "analysis";
  status: string;
  error_code: string;
  created_at: string;
  finished_at: string | null;
  created?: boolean;
  url?: string;
  summary?: Partial<
    Record<
      | "analyzed"
      | "groups"
      | "created"
      | "updated"
      | "unchanged"
      | "retired"
      | "affected_companies"
      | "snapshots_created"
      | "analysis_versions_created",
      number
    >
  >;
  results?: {
    cluster_uuid: string;
    version: number;
    graph_hash: string;
    state: string;
    analysis_version?: number;
    analysis_hash?: string;
  }[];
  result?: {
    cluster_uuid: string;
    graph_snapshot_id: number;
    graph_version: number;
    graph_hash: string;
    analysis_id: number | null;
    analysis_version: number | null;
    analysis_hash: string | null;
    explanation_id: number | null;
  };
}
