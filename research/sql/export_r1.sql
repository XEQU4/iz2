-- Supplier-scoped minimum snapshot; all SELECTs share one read-only snapshot.
\set ON_ERROR_STOP on
\getenv expected_database PGDATABASE
\getenv expected_port PGPORT
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'Asia/Qyzylorda';
SELECT current_setting('transaction_read_only')='on'
 AND current_setting('default_transaction_read_only')='on'
 AND current_setting('transaction_isolation')='repeatable read'
 AND current_database()=:'expected_database' AND inet_server_port()=:'expected_port'::int
 AND inet_server_addr() IN ('127.0.0.1'::inet,'::1'::inet)
 AND (SELECT count(*)=4 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind='r' AND c.relname IN
 ('companies_supplier','contracts_contract','ingestion_sourceobservation','owners_directorship')) AS guard_ok \gset
\if :guard_ok
\else
 \quit 3
\endif
WITH cohort AS (SELECT id FROM public.companies_supplier s WHERE EXISTS
 (SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id))
SELECT (SELECT count(*)<=5000 FROM cohort)
 AND (SELECT count(*)<=100000 FROM public.contracts_contract c JOIN cohort s ON s.id=c.supplier_id)
 AND ((SELECT count(*) FROM public.owners_directorship r JOIN cohort s ON s.id=r.supplier_id WHERE r.is_current)
 +(SELECT count(*) FROM public.owners_ownership r JOIN cohort s ON s.id=r.supplier_id WHERE r.is_current))<=50000 AS size_ok \gset
\if :size_ok
\else
 \quit 4
\endif
WITH cohort AS (SELECT id FROM public.companies_supplier s WHERE EXISTS
 (SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id))
SELECT json_build_object('table','meta','data',json_build_object(
 'snapshot_at',transaction_timestamp(),'as_of',CURRENT_DATE,'timezone',current_setting('TimeZone'),
 'read_only',current_setting('transaction_read_only'),'default_read_only',current_setting('default_transaction_read_only'),
 'isolation',current_setting('transaction_isolation'),'server_version',current_setting('server_version'),
 'target_matches_config',true,'local_target',true,
 'role_is_superuser',(SELECT rolsuper FROM pg_roles WHERE rolname=current_user),
 'company_count',(SELECT count(*) FROM cohort),
 'contract_count',(SELECT count(*) FROM public.contracts_contract c JOIN cohort s ON s.id=c.supplier_id),
 'current_role_count',((SELECT count(*) FROM public.owners_directorship r JOIN cohort s ON s.id=r.supplier_id WHERE is_current)
 +(SELECT count(*) FROM public.owners_ownership r JOIN cohort s ON s.id=r.supplier_id WHERE is_current)),
 'noncurrent_roles_not_exported',((SELECT count(*) FROM public.owners_directorship r JOIN cohort s ON s.id=r.supplier_id WHERE NOT is_current)
 +(SELECT count(*) FROM public.owners_ownership r JOIN cohort s ON s.id=r.supplier_id WHERE NOT is_current)),
 'demo_name_markers',(SELECT count(*) FROM public.companies_supplier s JOIN cohort c ON c.id=s.id WHERE name ~* '(synthetic|demo|test|демо|тест)'),
 'demo_source_markers',(SELECT count(DISTINCT o.supplier_id) FROM public.ingestion_sourceobservation o JOIN cohort c ON c.id=o.supplier_id WHERE source ~* '(synthetic|demo|test)')));

SELECT json_build_object('table','companies','data',coalesce(json_agg(row_to_json(t)),'[]'::json)) FROM (
 SELECT s.id::text,s.bin,s.is_supplier,s.is_customer,s.address,s.phone,s.email,
 btrim(s.address) AS sql_address,btrim(s.phone) AS sql_phone,lower(btrim(s.email)) AS sql_email
 FROM public.companies_supplier s WHERE EXISTS(SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id) ORDER BY s.id) t;

SELECT json_build_object('table','contact_facts','data',coalesce(json_agg(row_to_json(t)),'[]'::json)) FROM (
 SELECT f.supplier_id::text AS company_id,f.field,o.id::text AS observation_id,
 o.supplier_id::text AS observation_company_id,o.source,o.status,o.subject_key,
 o.normalized_values->'bin' AS payload_bin,o.normalized_values->f.field AS normalized_value,
 jsonb_typeof(o.normalized_values)='object' AS values_is_object,o.parser_version,o.observed_at,o.from_cache,
 o.source_url<>'' AS source_url_present
 FROM public.ingestion_selectedfact f JOIN public.ingestion_sourceobservation o ON o.id=f.observation_id
 WHERE f.field IN ('address','phone','email') AND EXISTS(SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=f.supplier_id)
 ORDER BY f.supplier_id,f.field) t;

WITH role_rows AS (
 SELECT id,'director' AS kind,supplier_id,director_id AS representation_id,person_identity_id,source_observation_id,
 identity_status,is_current,start_date,end_date,observed_from,observed_until,source FROM public.owners_directorship WHERE is_current
 UNION ALL SELECT id,'owner',supplier_id,owner_id,person_identity_id,source_observation_id,
 identity_status,is_current,start_date,end_date,observed_from,observed_until,source FROM public.owners_ownership WHERE is_current
)
SELECT json_build_object('table','roles','data',coalesce(json_agg(row_to_json(t)),'[]'::json)) FROM (
 SELECT r.id::text,r.kind,r.supplier_id::text AS company_id,r.representation_id::text,
 r.person_identity_id::text AS person_id,r.source_observation_id::text AS observation_id,
 r.identity_status,r.is_current,r.start_date,r.end_date,r.observed_from,r.observed_until,r.source,
 p.is_verified AS person_verified,p.iin AS person_iin,
 (CASE WHEN r.kind='director' THEN p.director_id ELSE p.owner_id END)::text AS person_representation_id,
 o.supplier_id::text AS observation_company_id,o.source AS observation_source,o.status AS observation_status,
 jsonb_typeof(o.normalized_values)='object' AS values_is_object,
 CASE WHEN r.kind='director' THEN o.normalized_values->'director_iin' END AS director_iin,
 CASE WHEN r.kind='director' THEN o.normalized_values->'director_iin_verified' END AS director_iin_verified,
 CASE WHEN r.kind='owner' THEN jsonb_typeof(o.normalized_values->'owners')='array' ELSE false END AS owners_is_list,
 CASE WHEN r.kind='owner' AND jsonb_typeof(o.normalized_values->'owners')='array' THEN
 (SELECT coalesce(jsonb_agg(jsonb_build_object('iin',item->'iin','iin_verified',item->'iin_verified')),'[]'::jsonb)
 FROM jsonb_array_elements(o.normalized_values->'owners') item WHERE jsonb_typeof(item)='object') ELSE '[]'::jsonb END AS owners,
 o.parser_version,o.observed_at
 FROM role_rows r LEFT JOIN public.owners_personidentity p ON p.id=r.person_identity_id
 LEFT JOIN public.ingestion_sourceobservation o ON o.id=r.source_observation_id
 WHERE EXISTS(SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=r.supplier_id)
 ORDER BY r.kind,r.id) t;

SELECT json_build_object('table','type_evidence','data',coalesce(json_agg(row_to_json(t)),'[]'::json)) FROM (
 SELECT s.id::text AS company_id,o.id::text AS observation_id,o.supplier_id::text AS observation_company_id,
 o.source,o.status,o.subject_key,o.normalized_values->'bin' AS payload_bin,
 o.normalized_values->'kgd_taxpayer_type' AS taxpayer_type,o.observed_at
 FROM public.companies_supplier s
 LEFT JOIN public.ingestion_companykgdstate k ON k.supplier_id=s.id AND k.source='kgd_taxpayer'
 LEFT JOIN public.ingestion_sourceobservation o ON o.id=k.last_successful_observation_id
 WHERE EXISTS(SELECT 1 FROM public.contracts_contract c WHERE c.supplier_id=s.id) ORDER BY s.id) t;

SELECT json_build_object('table','contract_days','data',coalesce(json_agg(row_to_json(t)),'[]'::json)) FROM (
 SELECT supplier_id::text AS company_id,contract_date,count(*) AS count,
 count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o WHERE o.contract_id=c.id AND o.source='legacy')) AS with_legacy,
 count(*) FILTER(WHERE EXISTS(SELECT 1 FROM public.ingestion_sourceobservation o WHERE o.contract_id=c.id
 AND o.source='goszakup_contracts' AND o.status='success' AND o.normalized_values->>'contract_number'=c.contract_number)) AS with_registry_success
 FROM public.contracts_contract c GROUP BY supplier_id,contract_date ORDER BY supplier_id,contract_date) t;

SELECT json_build_object('table','schema','data',json_agg(row_to_json(t))) FROM (
 SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public'
 AND table_name IN ('companies_supplier','contracts_contract','owners_directorship','owners_ownership','owners_personidentity',
 'ingestion_sourceobservation','ingestion_selectedfact','ingestion_companykgdstate') ORDER BY table_name,ordinal_position) t;
SELECT json_build_object('table','normalization_probes','data',json_agg(row_to_json(t))) FROM (
 SELECT label,kind,value,btrim(value) AS sql_strip,lower(btrim(value)) AS sql_lower FROM (VALUES
 ('nbsp','email',U&'\00A0EXAMPLE@INVALID\00A0'),('tab','phone',E'\tfixture\t'),
 ('em_space','address',U&'\2003fixture\2003'),('ascii','email',' FIXTURE@INVALID '),
 ('unicode_case','email',U&'\0130\03A3@INVALID')) v(label,kind,value)) t;
SELECT json_build_object('table','complete','data',json_build_object('read_only',current_setting('transaction_read_only')));
ROLLBACK;
