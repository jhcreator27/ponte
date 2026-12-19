-- PONTE: schema, regole di accesso (RLS) e limiti dei piani applicati nel database.
-- I messaggi d'errore che iniziano con "UPGRADE:" fanno comparire nell'app l'invito a cambiare piano.

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        text not null check (role in ('brand','creator')),
  name        text not null check (char_length(name) between 1 and 60),
  company     text check (char_length(company) <= 60),
  handle      text check (char_length(handle) <= 40),
  city        text check (char_length(city) <= 40),
  category    text check (category in ('Moda','Beauty','Food','Tech','Viaggi','Fitness','Gaming','Musica')),
  platform    text check (platform in ('Instagram','TikTok','YouTube','Twitch')),
  followers   integer not null default 0 check (followers between 0 and 1000000000),
  engagement  numeric(5,2) not null default 0 check (engagement between 0 and 100),
  price_from  integer not null default 0 check (price_from between 0 and 10000000),
  bio         text not null default '' check (char_length(bio) <= 300),
  plan        text not null default 'free',
  plan_status text not null default 'active',
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  check (role <> 'brand' or coalesce(company, '') <> '')
);

-- dati di fatturazione: solo il server (service_role) li legge e li scrive
create table public.billing (
  user_id            uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text not null unique
);

create table public.proposals (
  id             bigint generated always as identity primary key,
  brand_id       uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  title          text not null check (char_length(title) between 1 and 80),
  description    text not null check (char_length(description) between 1 and 1000),
  category       text not null check (category in ('Moda','Beauty','Food','Tech','Viaggi','Fitness','Gaming','Musica')),
  platform       text not null check (platform in ('Instagram','TikTok','YouTube','Twitch')),
  budget         integer not null check (budget between 50 and 1000000),
  deadline       date not null,
  city           text not null default 'Remoto' check (char_length(city) between 1 and 40),
  featured_until timestamptz,
  status         text not null default 'open' check (status in ('open','closed')),
  hidden         boolean not null default false,
  created_at     timestamptz not null default now()
);
create index on public.proposals (status, deadline);

create table public.applications (
  id          bigint generated always as identity primary key,
  proposal_id bigint not null references public.proposals(id) on delete cascade,
  creator_id  uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  fee         integer not null check (fee between 0 and 1000000),
  message     text not null check (char_length(message) between 1 and 1000),
  status      text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at  timestamptz not null default now(),
  unique (proposal_id, creator_id)
);

create table public.messages (
  id         bigint generated always as identity primary key,
  from_id    uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  to_id      uuid not null references public.profiles(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  read       boolean not null default false,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index on public.messages (to_id, created_at desc);

create table public.ads (
  id         bigint generated always as identity primary key,
  title      text not null check (char_length(title) between 1 and 80),
  body       text not null check (char_length(body) between 1 and 200),
  link       text not null check (link ~ '^https://\S+$'),
  label      text not null default 'Scopri' check (char_length(label) between 1 and 30),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.reports (
  id         bigint generated always as identity primary key,
  reporter   uuid not null default auth.uid(),
  kind       text not null check (kind in ('proposal','profile')),
  target     text not null check (char_length(target) <= 80),
  reason     text not null check (char_length(reason) between 1 and 300),
  created_at timestamptz not null default now()
);

create table public.admins (email text primary key);
create table public.stripe_events (id text primary key, created_at timestamptz not null default now());

-- ---------- funzioni di supporto ----------
create function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- limite del piano; null = illimitato. Un piano non pagato vale come gratuito.
create function public.plan_limit(p profiles, what text) returns integer language sql immutable as $$
  select case when p.plan_status in ('active','trialing') then
    case p.role || ':' || p.plan || ':' || what
      when 'brand:business:proposals' then 10   when 'brand:agency:proposals' then null
      when 'brand:business:visible'   then null when 'brand:agency:visible'   then null
      when 'brand:business:dm'        then 1    when 'brand:agency:dm'        then 1
      when 'creator:premium:apps'     then null when 'creator:prostudio:apps' then null
      else case p.role || ':' || what
        when 'brand:proposals' then 1 when 'brand:visible' then 10 when 'brand:dm' then 0 when 'creator:apps' then 5 end
    end
  else
    case p.role || ':' || what when 'brand:proposals' then 1 when 'brand:visible' then 10 when 'brand:dm' then 0 when 'creator:apps' then 5 end
  end;
$$;

create function public.is_premium(p profiles) returns boolean language sql immutable as $$
  select p.role = 'creator' and p.plan in ('premium','prostudio') and p.plan_status in ('active','trialing');
$$;

create function public.me() returns profiles language sql stable security definer set search_path = public as $$
  select * from profiles where id = auth.uid();
$$;

-- ---------- trigger: limiti dei piani ----------
create function public.check_proposal() returns trigger language plpgsql security definer set search_path = public as $$
declare p profiles; lim int; n int;
begin
  select * into p from profiles where id = new.brand_id;
  if p is null or p.role <> 'brand' then raise exception 'Solo le aziende possono pubblicare proposte'; end if;
  if new.deadline < current_date then raise exception 'La scadenza non può essere nel passato'; end if;
  lim := plan_limit(p, 'proposals');
  select count(*) into n from proposals where brand_id = new.brand_id and status = 'open' and deadline >= current_date;
  if lim is not null and n >= lim then
    raise exception 'UPGRADE:Il tuo piano consente % %', lim, case when lim = 1 then 'proposta attiva' else 'proposte attive' end;
  end if;
  return new;
end $$;
create trigger proposals_limit before insert on proposals for each row execute function check_proposal();

-- una proposta chiusa non si riapre (aggirerebbe il limite del piano)
create function public.no_reopen() returns trigger language plpgsql as $$
begin
  if old.status = 'closed' and new.status = 'open' then raise exception 'Una proposta chiusa non si può riaprire: pubblicane una nuova'; end if;
  return new;
end $$;
create trigger proposals_no_reopen before update on proposals for each row execute function no_reopen();

create function public.check_application() returns trigger language plpgsql security definer set search_path = public as $$
declare p profiles; lim int; month_n int; day_n int;
begin
  select * into p from profiles where id = new.creator_id;
  if p is null or p.role <> 'creator' then raise exception 'Solo i creator possono candidarsi'; end if;
  if not exists (select 1 from proposals where id = new.proposal_id and status = 'open' and not hidden and deadline >= current_date) then
    raise exception 'Proposta non più disponibile';
  end if;
  select count(*) filter (where created_at >= date_trunc('month', now())), count(*) filter (where created_at >= now() - interval '1 day')
    into month_n, day_n from applications where creator_id = new.creator_id;
  lim := plan_limit(p, 'apps');
  if lim is not null and month_n >= lim then raise exception 'UPGRADE:Hai usato le % candidature gratuite di questo mese', lim; end if;
  if day_n >= 30 then raise exception 'Troppe candidature oggi, riprova domani'; end if;
  return new;
end $$;
create trigger applications_limit before insert on applications for each row execute function check_application();

create function public.check_message() returns trigger language plpgsql security definer set search_path = public as $$
declare p profiles; n int;
begin
  select * into p from profiles where id = new.from_id;
  if p is null then raise exception 'Completa il profilo per scrivere'; end if;
  if not exists (select 1 from profiles where id = new.to_id and not hidden) then raise exception 'Destinatario non trovato'; end if;
  -- si risponde sempre a chi ci ha scritto; un creator scrive alle aziende a cui si è candidato;
  -- un'azienda scrive per prima solo con Business o Agency
  if not exists (select 1 from messages where from_id = new.to_id and to_id = new.from_id)
     and not exists (select 1 from applications a join proposals pr on pr.id = a.proposal_id where a.creator_id = new.from_id and pr.brand_id = new.to_id) then
    if p.role <> 'brand' then raise exception 'Puoi scrivere alle aziende dopo esserti candidato a una loro proposta'; end if;
    if plan_limit(p, 'dm') = 0 then raise exception 'UPGRADE:I messaggi diretti ai creator sono inclusi nei piani Business e Agency'; end if;
  end if;
  select count(*) into n from messages where from_id = new.from_id and created_at >= now() - interval '1 minute';
  if n >= 10 then raise exception 'Stai inviando troppi messaggi, aspetta un minuto'; end if;
  return new;
end $$;
create trigger messages_limit before insert on messages for each row execute function check_message();

-- ---------- regole di accesso ----------
alter table profiles enable row level security;
alter table billing enable row level security;
alter table proposals enable row level security;
alter table applications enable row level security;
alter table messages enable row level security;
alter table ads enable row level security;
alter table reports enable row level security;
alter table admins enable row level security;
alter table stripe_events enable row level security;

create policy "profili visibili" on profiles for select using (not hidden or id = auth.uid());
create policy "creo il mio profilo" on profiles for insert to authenticated with check (id = auth.uid());
create policy "modifico il mio profilo" on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "proposte visibili" on proposals for select using ((status = 'open' and not hidden) or brand_id = auth.uid());
create policy "pubblico le mie proposte" on proposals for insert to authenticated with check (brand_id = auth.uid());
create policy "chiudo le mie proposte" on proposals for update to authenticated using (brand_id = auth.uid()) with check (brand_id = auth.uid());

create policy "le mie candidature" on applications for select to authenticated using (creator_id = auth.uid());
create policy "mi candido" on applications for insert to authenticated with check (creator_id = auth.uid());

create policy "i miei messaggi" on messages for select to authenticated using (from_id = auth.uid() or to_id = auth.uid());
create policy "scrivo messaggi" on messages for insert to authenticated with check (from_id = auth.uid());

create policy "annunci attivi" on ads for select using (active);
create policy "segnalo" on reports for insert to authenticated with check (reporter = auth.uid());

-- colonne che gli utenti possono scrivere (piano, stato, visibilità e in evidenza solo dal server)
revoke insert, update on profiles, proposals, applications, messages, reports, ads, billing, admins, stripe_events from anon, authenticated;
revoke select on billing, admins, stripe_events, reports from anon, authenticated;
grant insert (id, role, name, company, handle, city, category, platform, followers, engagement, price_from, bio) on profiles to authenticated;
grant update (name, company, handle, city, category, platform, followers, engagement, price_from, bio) on profiles to authenticated;
grant insert (brand_id, title, description, category, platform, budget, deadline, city) on proposals to authenticated;
grant update (status) on proposals to authenticated;
grant insert (proposal_id, creator_id, fee, message) on applications to authenticated;
grant insert (from_id, to_id, body) on messages to authenticated;
grant insert (reporter, kind, target, reason) on reports to authenticated;

-- ---------- funzioni chiamate dall'app ----------
create function public.stats() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'proposals', (select count(*) from proposals where status = 'open' and not hidden and deadline >= current_date),
    'creators',  (select count(*) from profiles where role = 'creator' and not hidden),
    'budget',    (select coalesce(sum(budget), 0) from proposals where status = 'open' and not hidden and deadline >= current_date));
$$;

create function public.list_proposals(p_cat text default null, p_plat text default null, p_q text default null, p_sort text default 'new')
returns table (id bigint, title text, description text, category text, platform text, budget int, deadline date, city text,
  featured boolean, brand_id uuid, brand text, applicants int)
language sql stable security definer set search_path = public as $$
  select p.id, p.title, p.description, p.category, p.platform, p.budget, p.deadline, p.city,
    coalesce(p.featured_until > now(), false), p.brand_id, b.company,
    (select count(*) from applications a where a.proposal_id = p.id)::int
  from proposals p join profiles b on b.id = p.brand_id
  where p.status = 'open' and not p.hidden and not b.hidden and p.deadline >= current_date
    and (p_cat is null or p.category = p_cat) and (p_plat is null or p.platform = p_plat)
    and (p_q is null or p.title ilike '%' || p_q || '%' or p.description ilike '%' || p_q || '%' or b.company ilike '%' || p_q || '%' or p.city ilike '%' || p_q || '%')
  order by coalesce(p.featured_until > now(), false) desc,
    case when p_sort = 'budget' then p.budget end desc nulls last,
    case when p_sort = 'deadline' then p.deadline end asc nulls last,
    p.created_at desc
  limit 200;
$$;

create function public.list_creators(p_cat text default null, p_plat text default null, p_q text default null)
returns table (id uuid, name text, handle text, city text, category text, platform text, followers int, engagement numeric, price_from int, bio text, premium boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.handle, c.city, c.category, c.platform, c.followers, c.engagement, c.price_from, c.bio, is_premium(c)
  from profiles c
  where c.role = 'creator' and not c.hidden
    and (p_cat is null or c.category = p_cat) and (p_plat is null or c.platform = p_plat)
    and (p_q is null or c.name ilike '%' || p_q || '%' or c.handle ilike '%' || p_q || '%' or c.city ilike '%' || p_q || '%' or c.bio ilike '%' || p_q || '%')
  order by is_premium(c) desc, c.followers desc
  limit 200;
$$;

create function public.my_usage() returns json language plpgsql stable security definer set search_path = public as $$
declare p profiles := me(); used int;
begin
  if p is null then return null; end if;
  if p.role = 'brand' then select count(*) into used from proposals where brand_id = p.id and status = 'open' and deadline >= current_date;
  else select count(*) into used from applications where creator_id = p.id and created_at >= date_trunc('month', now()); end if;
  return json_build_object('used', used, 'limit', plan_limit(p, case when p.role = 'brand' then 'proposals' else 'apps' end),
    'has_billing', exists (select 1 from billing where user_id = p.id), 'admin', is_admin());
end $$;

create function public.my_activity() returns json language plpgsql stable security definer set search_path = public as $$
declare p profiles := me();
begin
  if p is null then raise exception 'Completa il profilo per continuare'; end if;
  if p.role = 'brand' then
    return coalesce((select json_agg(x order by x.created_at desc) from (
      select pr.id, pr.title, pr.budget, pr.deadline, pr.status, pr.created_at, coalesce(pr.featured_until > now(), false) as featured,
        (select count(*) from applications a where a.proposal_id = pr.id) as applicants
      from proposals pr where pr.brand_id = p.id order by pr.created_at desc limit 100) x), '[]');
  end if;
  return coalesce((select json_agg(x order by x.created_at desc) from (
    select a.id, a.fee, a.status, a.created_at, pr.title, b.company as brand
    from applications a join proposals pr on pr.id = a.proposal_id join profiles b on b.id = pr.brand_id
    where a.creator_id = p.id order by a.created_at desc limit 100) x), '[]');
end $$;

create function public.proposal_applications(p_id bigint) returns json language plpgsql stable security definer set search_path = public as $$
declare p profiles := me(); lim int; total int;
begin
  if not exists (select 1 from proposals where id = p_id and brand_id = auth.uid()) then raise exception 'Proposta non trovata'; end if;
  lim := plan_limit(p, 'visible');
  select count(*) into total from applications where proposal_id = p_id;
  return json_build_object('total', total, 'hidden_by_plan', greatest(0, total - coalesce(lim, total)),
    'applications', coalesce((select json_agg(x) from (
      select a.id, a.fee, a.message, a.status, c.id as creator_id, c.name, c.handle, c.platform, c.followers, is_premium(c) as premium
      from applications a join profiles c on c.id = a.creator_id
      where a.proposal_id = p_id order by a.created_at limit lim) x), '[]'));
end $$;

create function public.set_application_status(p_id bigint, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('pending','accepted','rejected') then raise exception 'Stato non valido'; end if;
  update applications a set status = p_status from proposals pr
    where a.id = p_id and pr.id = a.proposal_id and pr.brand_id = auth.uid();
  if not found then raise exception 'Candidatura non trovata'; end if;
end $$;

create function public.my_messages() returns json language plpgsql security definer set search_path = public as $$
declare r json;
begin
  select coalesce(json_agg(x order by x.created_at desc), '[]') into r from (
    select m.id, m.body, m.created_at, m.from_id, m.to_id,
      coalesce(f.company, f.name) as from_name, coalesce(t.company, t.name) as to_name
    from messages m join profiles f on f.id = m.from_id join profiles t on t.id = m.to_id
    where m.from_id = auth.uid() or m.to_id = auth.uid() order by m.created_at desc limit 200) x;
  update messages set read = true where to_id = auth.uid() and not read;
  return r;
end $$;

-- ---------- admin ----------
create function public.admin_overview() returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Accesso riservato'; end if;
  return json_build_object(
    'brands', (select count(*) from profiles where role = 'brand'),
    'creators', (select count(*) from profiles where role = 'creator'),
    'open_proposals', (select count(*) from proposals where status = 'open' and deadline >= current_date),
    'applications', (select count(*) from applications),
    'subs', coalesce((select json_agg(s) from (select role, plan, count(*) as n from profiles where plan <> 'free' and plan_status in ('active','trialing') group by role, plan) s), '[]'),
    'ads', coalesce((select json_agg(a order by a.created_at desc) from ads a), '[]'),
    'reports', coalesce((select json_agg(r order by r.created_at desc) from (select * from reports order by created_at desc limit 100) r), '[]'));
end $$;

create function public.admin_add_ad(p_title text, p_body text, p_link text, p_label text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Accesso riservato'; end if;
  insert into ads (title, body, link, label) values (p_title, p_body, p_link, coalesce(nullif(trim(p_label), ''), 'Scopri'));
end $$;

create function public.admin_toggle_ad(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Accesso riservato'; end if;
  update ads set active = not active where id = p_id;
end $$;

create function public.admin_hide(p_kind text, p_target text, p_hidden boolean default true) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Accesso riservato'; end if;
  if p_kind = 'proposal' then update proposals set hidden = p_hidden where id = p_target::bigint;
  elsif p_kind = 'profile' then update profiles set hidden = p_hidden where id = p_target::uuid;
  else raise exception 'Tipo non valido'; end if;
end $$;

-- le funzioni interne non si chiamano dall'app
revoke execute on function public.plan_limit(profiles, text), public.check_proposal(), public.check_application(), public.check_message() from public, anon, authenticated;
