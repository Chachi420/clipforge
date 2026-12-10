-- Rebuilds the live public schema as DDL from the Postgres catalog (read-only).
-- Used by scripts/clone-prod.py. One row per statement, in apply order.
with t as (
  select c.oid, format('%I.%I', n.nspname, c.relname) as name, c.relrowsecurity, c.relforcerowsecurity, c.relacl
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
)
select ord, ddl from (
  -- 1. enums
  select 1 as ord, format('create type %I.%I as enum (%s);', n.nspname, ty.typname,
         (select string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder) from pg_enum e where e.enumtypid = ty.oid)) as ddl
  from pg_type ty join pg_namespace n on n.oid = ty.typnamespace
  where n.nspname = 'public' and ty.typtype = 'e'
  union all
  -- 2. tables (columns, defaults, not null)
  select 2, format('create table %s (%s);', t.name,
         string_agg(format('%I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
                           coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), ''),
                           case when a.attnotnull then ' not null' else '' end), ', ' order by a.attnum))
  from t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  group by t.name
  union all
  -- 3. pk / unique / check, then 4. foreign keys
  select case when co.contype = 'f' then 4 else 3 end,
         format('alter table %s add constraint %I %s;', t.name, co.conname, pg_get_constraintdef(co.oid))
  from t join pg_constraint co on co.conrelid = t.oid
  union all
  -- 5. indexes not owned by a constraint
  select 5, pg_get_indexdef(i.indexrelid) || ';'
  from t join pg_index i on i.indrelid = t.oid
  where not exists (select 1 from pg_constraint co where co.conindid = i.indexrelid)
  union all
  -- 6. functions (definition carries security definer / search_path)
  select 6, pg_get_functiondef(p.oid) || ';'
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all
  -- 7. triggers whose function we own (public), on any schema (incl. auth.users)
  select 7, pg_get_triggerdef(tg.oid) || ';'
  from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid join pg_namespace pn on pn.oid = p.pronamespace
  where not tg.tgisinternal and pn.nspname = 'public'
  union all
  -- 8. RLS flags
  select 8, format('alter table %s %s row level security;', t.name, case when t.relrowsecurity then 'enable' else 'disable' end) from t
  union all
  select 8, format('alter table %s force row level security;', t.name) from t where t.relforcerowsecurity
  union all
  -- 9. policies (public + storage)
  select 9, format('create policy %I on %I.%I as %s for %s to %s%s%s;', pol.policyname, pol.schemaname, pol.tablename,
         lower(pol.permissive), lower(pol.cmd), array_to_string(pol.roles, ', '),
         coalesce(' using (' || pol.qual || ')', ''), coalesce(' with check (' || pol.with_check || ')', ''))
  from pg_policies pol where pol.schemaname in ('public', 'storage')
  union all
  -- 10. exact table grants for the API roles (replaces local defaults)
  select 10, format('revoke all on %s from anon, authenticated, service_role;', t.name) from t
  union all
  select 11, format('grant %s on %s to %I;', acl.privilege_type, t.name, r.rolname)
  from t cross join lateral aclexplode(t.relacl) acl join pg_roles r on r.oid = acl.grantee
  where r.rolname in ('anon', 'authenticated', 'service_role')
) x
order by ord, ddl;
