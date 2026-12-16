-- RAVQEN — تقوية الأمان والثبات (شغّله مرة واحدة)

-- 1) فهارس لسرعة الاستعلامات مع زيادة المنتجات والطلبات
create index if not exists products_cat_idx   on public.products (category, sort_order);
create index if not exists products_sort_idx  on public.products (sort_order, created_at desc);
create index if not exists orders_status_idx  on public.orders (status, created_at desc);

-- 2) حد للطلبات المزعجة حسب عنوان الـ IP (بيتخزّن مشفّر، 8 طلبات في الساعة)
alter table public.orders add column if not exists ip_hash text;
create index if not exists orders_ip_idx on public.orders (ip_hash, created_at);

create or replace function public.orders_ip_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare h json; ip text; hsh text;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then h := null; end;
  ip := coalesce(nullif(h ->> 'cf-connecting-ip', ''), split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1));
  if ip is not null and ip <> '' then
    hsh := encode(sha256(convert_to('rq1:' || ip, 'utf8')), 'hex');
    if (select count(*) from public.orders where ip_hash = hsh and created_at > now() - interval '1 hour') >= 8 then
      raise exception 'too_many';
    end if;
    new.ip_hash := hsh;
  end if;
  return new;
end $$;
drop trigger if exists orders_ip_trg on public.orders;
create trigger orders_ip_trg before insert on public.orders for each row execute function public.orders_ip_guard();

-- 3) مهلة قصوى للاستعلامات حتى لا يعلّق استعلام بطيء قاعدة البيانات
do $$ begin
  alter role anon set statement_timeout = '5s';
  alter role authenticated set statement_timeout = '15s';
exception when others then null; end $$;
