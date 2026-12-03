-- Aggregates only. No application startup, temporary tables or database writes.
\set ON_ERROR_STOP on
\getenv expected_database PGDATABASE
\getenv expected_port PGPORT
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'Asia/Qyzylorda';
SELECT current_setting('transaction_read_only') = 'on'
   AND current_setting('default_transaction_read_only') = 'on'
   AND current_setting('transaction_isolation') = 'repeatable read'
   AND current_database() = :'expected_database'
   AND inet_server_port() = :'expected_port'::int
   AND inet_server_addr() IN ('127.0.0.1'::inet, '::1'::inet)
   AND (SELECT count(*) = 4 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind='r' AND c.relname IN
        ('companies_supplier','contracts_contract','ingestion_sourceobservation','django_migrations')) AS guard_ok \gset
\if :guard_ok
\else
  \quit 3
\endif
SELECT json_build_object('section','guard','read_only',current_setting('transaction_read_only'),
 'default_read_only',current_setting('default_transaction_read_only'),
 'isolation',current_setting('transaction_isolation'),'timezone',current_setting('TimeZone'),
 'snapshot_at',transaction_timestamp(),'server_version',current_setting('server_version'),
 'target_matches_config',true,'local_target',true,
 'role_is_superuser',(SELECT rolsuper FROM pg_roles WHERE rolname=current_user));
-- Stop before the richer checks if catalogue sizes exceed this R0 budget.
SELECT (SELECT count(*) <= 100000 FROM public.companies_supplier)
   AND (SELECT count(*) <= 100000 FROM public.contracts_contract)
   AND (SELECT count(*) <= 1000000 FROM public.ingestion_sourceobservation) AS size_ok \gset
\if :size_ok
\else
  \quit 4
\endif

SELECT json_build_object('section','schema','columns',json_agg(row_to_json(t))) FROM (
 SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns
 WHERE table_schema='public' AND table_name IN
 ('companies_supplier','contracts_contract','owners_personidentity','owners_directorship','owners_ownership',
  'ingestion_sourceobservation','ingestion_selectedfact','ingestion_companykgdstate','graph_graphsnapshot')
 ORDER BY table_name,ordinal_position) t;
SELECT json_build_object('section','migrations','rows',json_agg(row_to_json(t))) FROM (
 SELECT app,count(*) AS applied,max(name) AS latest FROM public.django_migrations
 WHERE app IN ('companies','contracts','owners','ingestion','graph') GROUP BY app ORDER BY app) t;

SELECT json_build_object('section','catalogue','total',count(*),
 'supplier_flag',count(*) FILTER(WHERE is_supplier),'customer_flag',count(*) FILTER(WHERE is_customer),
 'both_flags',count(*) FILTER(WHERE is_supplier AND is_customer),
 'neither_flag',count(*) FILTER(WHERE NOT is_supplier AND NOT is_customer),
 'invalid_identifier_shape',count(*) FILTER(WHERE bin !~ '^[0-9]{12}$'),
 'distinct_identifiers',count(DISTINCT bin),'created_min',min(created_at),'created_max',max(created_at),
 'registration_min',min(registration_date),'registration_max',max(registration_date),
 'registration_missing',count(*) FILTER(WHERE registration_date IS NULL),
 'name_missing',count(*) FILTER(WHERE btrim(name)=''),
 'kopf_filled',count(*) FILTER(WHERE btrim(kopf)<>'')) FROM public.companies_supplier;
SELECT json_build_object('section','contracts','total',count(*),'date_min',min(contract_date),
 'date_max',max(contract_date),'created_min',min(created_at),'created_max',max(created_at),
 'future_dates',count(*) FILTER(WHERE contract_date > CURRENT_DATE),
 'distinct_suppliers',count(DISTINCT supplier_id),'distinct_customers',count(DISTINCT customer_id),
 'missing_customer',count(*) FILTER(WHERE customer_id IS NULL),
 'missing_external_id',count(*) FILTER(WHERE contract_gos_id IS NULL),
 'distinct_external_ids',count(DISTINCT contract_gos_id),'distinct_numbers',count(DISTINCT contract_number),
 'missing_tender',count(*) FILTER(WHERE btrim(tender_id)=''),
 'zero_amount',count(*) FILTER(WHERE amount=0),'negative_amount',count(*) FILTER(WHERE amount<0)) FROM public.contracts_contract;
WITH x AS (SELECT contract_date,count(*) AS n FROM public.contracts_contract GROUP BY contract_date)
SELECT json_build_object('section','contract_period','distinct_dates',count(*),'max_contracts_per_date',max(n)) FROM x;
SELECT json_build_object('section','contract_dates','rows',json_agg(row_to_json(x))) FROM (
 SELECT contract_date,count(*) AS contracts FROM public.contracts_contract GROUP BY contract_date ORDER BY contract_date) x;
SELECT json_build_object('section','cohort','supplier_flag_without_contract',count(*) FILTER(WHERE s.is_supplier AND NOT EXISTS
 (SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id)),
 'contract_supplier_without_flag',count(*) FILTER(WHERE NOT s.is_supplier AND EXISTS
 (SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id))) FROM public.companies_supplier s;

-- SQL btrim handles ASCII spaces; exact Python Unicode strip equivalence is a later offline check.
WITH cohorts AS (
 SELECT 'catalogue' AS cohort,s.* FROM public.companies_supplier s
 UNION ALL SELECT 'contract_suppliers',s.* FROM public.companies_supplier s
 WHERE EXISTS(SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id)
), cells AS (
 SELECT cohort,id,v.kind,v.raw,v.value FROM cohorts
 CROSS JOIN LATERAL (VALUES ('phone',phone,btrim(phone)),('email',email,lower(btrim(email))),
 ('address',address,btrim(address))) v(kind,raw,value)
), freq AS (
 SELECT cohort,kind,value,count(*) AS n FROM cells
 WHERE value<>'' AND NOT(kind='email' AND value IN ('info@adata.kz','support@adata.kz'))
 GROUP BY cohort,kind,value
), totals AS (
 SELECT cohort,kind,count(*) AS denominator,count(*) FILTER(WHERE value<>'') AS filled,
 count(*) FILTER(WHERE raw<>btrim(raw)) AS outer_ascii_spaces,
 count(*) FILTER(WHERE kind='phone' AND value<>'' AND value !~ '^7[0-9]{10}$') AS phone_noncanonical,
 count(*) FILTER(WHERE kind='email' AND value IN ('info@adata.kz','support@adata.kz')) AS excluded_email,
 count(*) FILTER(WHERE lower(value) IN ('-','—','null','none','нет данных','информация отсутствует')) AS placeholder_markers
 FROM cells GROUP BY cohort,kind
), repetition AS (
 SELECT cohort,kind,count(*) AS distinct_eligible_values,count(*) FILTER(WHERE n>1) AS repeated_values,
 coalesce(sum(n) FILTER(WHERE n>1),0) AS records_in_repeats,max(n) AS max_frequency,
 count(*) FILTER(WHERE n>20) AS over_limit_values,
 coalesce(sum(n) FILTER(WHERE n>20),0) AS over_limit_records,
 coalesce(sum(n*(n-1)/2) FILTER(WHERE n BETWEEN 2 AND 20),0) AS eligible_pairs_within_type
 FROM freq GROUP BY cohort,kind)
SELECT json_build_object('section','contacts','rows',json_agg(row_to_json(x))) FROM (
 SELECT t.*,r.distinct_eligible_values,r.repeated_values,r.records_in_repeats,r.max_frequency,
 r.over_limit_values,r.over_limit_records,r.eligible_pairs_within_type
 FROM totals t LEFT JOIN repetition r USING(cohort,kind) ORDER BY cohort,kind) x;

WITH cells AS (
 SELECT s.id,v.kind,v.value FROM public.companies_supplier s
 CROSS JOIN LATERAL (VALUES ('phone',btrim(phone)),('email',lower(btrim(email))),('address',btrim(address))) v(kind,value)
 WHERE value<>'' AND NOT(kind='email' AND value IN ('info@adata.kz','support@adata.kz'))
), frequencies AS (SELECT kind,value,count(*) AS n FROM cells GROUP BY kind,value), pairs AS (
 SELECT a.id AS a,b.id AS b,a.kind FROM cells a JOIN cells b ON a.kind=b.kind AND a.value=b.value AND a.id<b.id
 JOIN frequencies f ON f.kind=a.kind AND f.value=a.value WHERE f.n BETWEEN 2 AND 20
), distinct_pairs AS (SELECT a,b,count(*) AS kinds FROM pairs GROUP BY a,b)
SELECT json_build_object('section','contact_pair_overlap','typed_pairs',(SELECT count(*) FROM pairs),
 'distinct_pairs',count(*),'pairs_with_multiple_contact_types',count(*) FILTER(WHERE kinds>=2)) FROM distinct_pairs;
SELECT json_build_object('section','supplier_contact_coverage','total',count(*),
 'all_three',count(*) FILTER(WHERE btrim(address)<>'' AND btrim(phone)<>'' AND btrim(email)<>''),
 'none',count(*) FILTER(WHERE btrim(address)='' AND btrim(phone)='' AND btrim(email)=''))
 FROM public.companies_supplier s WHERE EXISTS(SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id);

WITH x AS (SELECT lower(regexp_replace(btrim(name),'\s+',' ','g')) AS k,count(*) AS n
 FROM public.companies_supplier WHERE btrim(name)<>'' GROUP BY 1)
SELECT json_build_object('section','repeated_names','groups',count(*) FILTER(WHERE n>1),
 'records',coalesce(sum(n) FILTER(WHERE n>1),0),'identity_inference',false) FROM x;

WITH x AS (
 SELECT CASE WHEN source IN ('legacy','goszakup_contracts','goszakup_supplier','adata','kgd_taxpayer','kgd_tax_debt',
 'synthetic_demo') THEN source ELSE 'other' END AS source,
 CASE WHEN status IN ('success','not_found','not_checked','invalid','unavailable') THEN status ELSE 'other' END AS status,
 count(*) AS n,count(DISTINCT supplier_id) AS companies,min(observed_at) AS first_observed,max(observed_at) AS last_observed,
 count(*) FILTER(WHERE from_cache) AS cached,count(*) FILTER(WHERE source_url='') AS no_url
 FROM public.ingestion_sourceobservation GROUP BY 1,2 ORDER BY 1,2)
SELECT json_build_object('section','observation_sources','rows',json_agg(row_to_json(x))) FROM x;
WITH x AS (
 SELECT f.field,count(*) AS total,count(*) FILTER(WHERE o.source='legacy' OR o.status<>'success') AS legacy_or_unconfirmed,
 count(*) FILTER(WHERE o.supplier_id IS DISTINCT FROM f.supplier_id) AS wrong_company,
 count(*) FILTER(WHERE o.subject_key IS DISTINCT FROM 'company:'||s.bin) AS wrong_subject,
 count(*) FILTER(WHERE o.normalized_values->>'bin' IS DISTINCT FROM s.bin) AS wrong_payload_identifier,
 count(*) FILTER(WHERE o.observed_at < transaction_timestamp()-interval '7 days') AS older_than_7d,
 count(*) FILTER(WHERE o.source<>'legacy' AND (o.normalized_values->>f.field) IS DISTINCT FROM
 CASE f.field WHEN 'phone' THEN s.phone WHEN 'email' THEN s.email ELSE s.address END) AS nonlegacy_value_mismatch
 FROM public.ingestion_selectedfact f JOIN public.ingestion_sourceobservation o ON o.id=f.observation_id
 JOIN public.companies_supplier s ON s.id=f.supplier_id
 WHERE f.field IN ('phone','email','address') GROUP BY f.field ORDER BY f.field)
SELECT json_build_object('section','selected_contacts','rows',json_agg(row_to_json(x))) FROM x;
SELECT json_build_object('section','provenance_coverage',
 'companies_with_nonlegacy_success',count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o
 WHERE o.supplier_id=s.id AND o.source IN ('goszakup_supplier','adata','goszakup_contracts') AND o.status='success'
 AND o.subject_key='company:'||s.bin AND o.normalized_values->>'bin'=s.bin)),
 'companies_without_observations',count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o WHERE o.supplier_id=s.id)))
 FROM public.companies_supplier s;
SELECT json_build_object('section','contract_provenance',
 'with_registry_success',count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o
 WHERE o.contract_id=c.id AND o.source='goszakup_contracts' AND o.status='success'
 AND o.normalized_values->>'contract_number'=c.contract_number)),
 'with_legacy',count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o WHERE o.contract_id=c.id AND o.source='legacy')),
 'without_observation',count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o WHERE o.contract_id=c.id)))
 FROM public.contracts_contract c;

WITH x AS (
 SELECT s.id,CASE WHEN o.status='success' AND o.supplier_id=s.id AND o.subject_key='company:'||s.bin
 AND o.normalized_values->>'bin'=s.bin AND o.normalized_values->>'kgd_taxpayer_type' IN ('UL','UL_NR','IP')
 THEN o.normalized_values->>'kgd_taxpayer_type' ELSE 'unknown' END AS subject_type
 FROM public.companies_supplier s LEFT JOIN public.ingestion_companykgdstate k ON k.supplier_id=s.id AND k.source='kgd_taxpayer'
 LEFT JOIN public.ingestion_sourceobservation o ON o.id=k.last_successful_observation_id
), t AS (SELECT subject_type,count(*) AS catalogue,count(*) FILTER(WHERE EXISTS
 (SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=x.id)) AS contract_suppliers
 FROM x GROUP BY subject_type ORDER BY subject_type)
SELECT json_build_object('section','subject_types_last_success','rows',json_agg(row_to_json(t))) FROM t;

WITH roles AS (
 SELECT r.*,p.is_verified,p.iin,p.director_id AS identity_director,o.status,o.supplier_id AS obs_company,
 o.source AS obs_source,o.normalized_values AS data
 FROM public.owners_directorship r LEFT JOIN public.owners_personidentity p ON p.id=r.person_identity_id
 LEFT JOIN public.ingestion_sourceobservation o ON o.id=r.source_observation_id
), eligible AS (
 SELECT * FROM roles WHERE is_current AND (start_date IS NULL OR start_date<=CURRENT_DATE)
 AND (end_date IS NULL OR end_date>CURRENT_DATE) AND identity_status='verified' AND is_verified AND iin<>''
 AND identity_director=director_id AND obs_company=supplier_id AND status='success' AND obs_source=source
 AND data->'director_iin_verified'='true'::jsonb AND data->>'director_iin'=iin
), shared AS (SELECT person_identity_id,count(DISTINCT supplier_id) AS n FROM eligible GROUP BY person_identity_id)
SELECT json_build_object('section','directors','all_roles',(SELECT count(*) FROM roles),
 'current_roles',(SELECT count(*) FROM roles WHERE is_current),
 'current_start_unknown',(SELECT count(*) FROM roles WHERE is_current AND start_date IS NULL),
 'current_end_unknown',(SELECT count(*) FROM roles WHERE is_current AND end_date IS NULL),
 'eligible_roles',(SELECT count(*) FROM eligible),'eligible_people',(SELECT count(*) FROM shared),
 'shared_eligible_people',(SELECT count(*) FROM shared WHERE n>1),
 'people_total',(SELECT count(*) FROM public.owners_personidentity),
 'people_verified',(SELECT count(*) FROM public.owners_personidentity WHERE is_verified),
 'ownership_rows',(SELECT count(*) FROM public.owners_ownership));

SELECT json_build_object('section','mixing_signals','label_is_ground_truth',false,
 'name_marker_rows',count(*) FILTER(WHERE name ~* '(synthetic|demo|test|демо|тест)'),
 'example_domain_rows',count(*) FILTER(WHERE lower(email) ~ '@([^@]*\.)?(example\.(com|org|net)|test\.invalid)$'),
 'explicit_synthetic_observation_companies',count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o
 WHERE o.supplier_id=s.id AND o.source='synthetic_demo')),
 'other_demo_source_marker_companies',count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o
 WHERE o.supplier_id=s.id AND o.source ~* '(synthetic|demo|test)' AND o.source<>'synthetic_demo')))
 FROM public.companies_supplier s;
SELECT json_build_object('section','saved_graph','groups',count(*),'active_groups',count(*) FILTER(WHERE is_active),
 'snapshots',(SELECT count(*) FROM public.graph_graphsnapshot),'evidence_edges',(SELECT count(*) FROM public.graph_evidenceedge),
 'active_evidence_edges',(SELECT count(*) FROM public.graph_evidenceedge WHERE is_active),
 'legacy_connection_rows',(SELECT count(*) FROM public.graph_connection)) FROM public.graph_riskcluster;
SELECT json_build_object('section','complete','read_only',current_setting('transaction_read_only'));
ROLLBACK;
