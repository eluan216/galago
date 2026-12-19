-- Follow-up to marketplace pricing:
--   1. Pin galago_vendor_cost_kobo search_path (matches the live hotfix).
--   2. Hide orders.metadata from signed-in PostgREST reads. Vendor cost,
--      profit, and provider dispatch fields stay service_role-only.

alter function public.galago_vendor_cost_kobo(numeric, integer, text)
  set search_path = public;

revoke select on table public.orders from public, anon, authenticated;

do $galago_orders_select$
declare
  cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'orders'
    and column_name <> 'metadata';

  if cols is null or cols = '' then
    raise exception 'public.orders has no grantable columns';
  end if;

  execute format(
    'grant select (%s) on table public.orders to authenticated',
    cols
  );
end
$galago_orders_select$;

grant all on table public.orders to service_role;
