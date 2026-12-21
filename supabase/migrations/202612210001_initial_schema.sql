create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete restrict,
  name text not null,
  destination text not null default '',
  description text not null default '',
  cover_photo text not null default '',
  start_date date,
  end_date date,
  budget bigint not null default 0 check (budget >= 0),
  currency text not null default 'PHP',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_date is null or end_date is null or end_date >= start_date)
);

create table if not exists public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  invited_email text not null,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  invited_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (trip_id, user_id)
);

create unique index if not exists trip_members_pending_email
  on public.trip_members (trip_id, lower(invited_email))
  where status = 'pending';

create table if not exists public.participants (
  id text primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  email text not null default '',
  color text not null default '#91a6b0',
  unique (trip_id, id)
);

create table if not exists public.destinations (
  id text primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  type text not null default 'Other',
  location text not null default '',
  map_url text not null default '',
  visit_date date,
  visit_time time,
  budget bigint not null default 0 check (budget >= 0),
  notes text not null default '',
  reminder text not null default '',
  photo text not null default '',
  activities jsonb not null default '[]'::jsonb check (jsonb_typeof(activities) = 'array'),
  position integer not null default 0,
  unique (trip_id, id)
);

create table if not exists public.itinerary_items (
  id text primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  destination_id text,
  title text not null,
  details text not null default '',
  starts_at timestamptz,
  item_type text not null default 'activity',
  position integer not null default 0,
  foreign key (trip_id, destination_id) references public.destinations (trip_id, id) on delete cascade
);

create table if not exists public.expenses (
  id text primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  title text not null,
  amount bigint not null check (amount > 0),
  category text not null,
  paid_by text,
  destination_id text,
  expense_date date not null,
  split_type text not null check (split_type in ('equal', 'custom', 'percentage')),
  notes text not null default '',
  unique (trip_id, id),
  foreign key (trip_id, paid_by) references public.participants (trip_id, id),
  foreign key (trip_id, destination_id) references public.destinations (trip_id, id)
);

create table if not exists public.expense_splits (
  expense_id text not null,
  trip_id uuid not null references public.trips (id) on delete cascade,
  participant_id text not null,
  amount bigint not null check (amount >= 0),
  percentage numeric(7, 4),
  primary key (expense_id, participant_id),
  foreign key (trip_id, participant_id) references public.participants (trip_id, id),
  foreign key (trip_id, expense_id) references public.expenses (trip_id, id) on delete cascade
);

create table if not exists public.contributions (
  id text primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  participant_id text not null,
  amount bigint not null check (amount > 0),
  payment_date date not null,
  method text not null default 'Cash',
  status text not null check (status in ('paid', 'pending')),
  notes text not null default '',
  foreign key (trip_id, participant_id) references public.participants (trip_id, id)
);

create table if not exists public.settlements (
  id text primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  from_participant_id text not null,
  to_participant_id text not null,
  amount bigint not null check (amount > 0),
  settlement_date date not null,
  status text not null check (status in ('paid', 'pending')),
  foreign key (trip_id, from_participant_id) references public.participants (trip_id, id),
  foreign key (trip_id, to_participant_id) references public.participants (trip_id, id)
);

create table if not exists public.expense_categories (
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  primary key (trip_id, name)
);

create table if not exists public.destination_categories (
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  primary key (trip_id, name)
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do update
    set email = excluded.email,
        full_name = case when profiles.full_name = '' then excluded.full_name else profiles.full_name end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.get_trip_role(target_trip_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when t.owner_id = auth.uid() then 'owner'
    else (
      select m.role
      from public.trip_members m
      where m.trip_id = target_trip_id
        and m.user_id = auth.uid()
        and m.status = 'accepted'
      limit 1
    )
  end
  from public.trips t
  where t.id = target_trip_id
$$;

create or replace function public.can_access_trip(target_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.get_trip_role(target_trip_id) is not null
$$;

create or replace function public.can_edit_trip(target_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.get_trip_role(target_trip_id) in ('owner', 'admin', 'editor'), false)
$$;

create or replace function public.create_trip_with_data(
  trip_values jsonb,
  participant_values jsonb default '[]'::jsonb,
  destination_values jsonb default '[]'::jsonb,
  expense_category_values jsonb default '[]'::jsonb,
  destination_category_values jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  created_trip_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in is required to create a trip.';
  end if;
  if nullif(trim(trip_values ->> 'name'), '') is null
    or nullif(trim(trip_values ->> 'destination'), '') is null then
    raise exception 'Trip name and main destination are required.';
  end if;

  insert into public.trips (
    owner_id, name, destination, description, cover_photo, start_date, end_date, budget, currency
  ) values (
    auth.uid(),
    trim(trip_values ->> 'name'),
    coalesce(trip_values ->> 'destination', ''),
    coalesce(trip_values ->> 'description', ''),
    coalesce(trip_values ->> 'coverPhoto', ''),
    nullif(trip_values ->> 'startDate', '')::date,
    nullif(trip_values ->> 'endDate', '')::date,
    coalesce((trip_values ->> 'budget')::bigint, 0),
    coalesce(nullif(trip_values ->> 'currency', ''), 'PHP')
  )
  returning id into created_trip_id;

  insert into public.trip_members (trip_id, user_id, invited_email, role, status, invited_by)
  values (created_trip_id, auth.uid(), coalesce(auth.jwt() ->> 'email', ''), 'owner', 'accepted', auth.uid());

  insert into public.participants (id, trip_id, name, email, color)
  select coalesce(nullif(x.id, ''), gen_random_uuid()::text), created_trip_id, x.name, coalesce(x.email, ''), coalesce(x.color, '#91a6b0')
  from jsonb_to_recordset(coalesce(participant_values, '[]'::jsonb)) as x(id text, name text, email text, color text);

  insert into public.destinations (id, trip_id, name, type, location, map_url, visit_date, visit_time, budget, notes, reminder, photo, activities, position)
  select coalesce(nullif(x.id, ''), gen_random_uuid()::text), created_trip_id, x.name,
    coalesce(x.type, 'Other'), coalesce(x.location, ''), coalesce(x."mapUrl", ''),
    nullif(x."date", '')::date, nullif(x."time", '')::time, coalesce(x.budget, 0),
    coalesce(x.notes, ''), coalesce(x.reminder, ''), coalesce(x.photo, ''),
    coalesce(x.activities, '[]'::jsonb), coalesce(x."order", 0)
  from jsonb_to_recordset(coalesce(destination_values, '[]'::jsonb)) as x(
    id text, name text, type text, location text, "mapUrl" text, "date" text, "time" text,
    budget bigint, notes text, reminder text, photo text, activities jsonb, "order" integer
  );

  insert into public.expense_categories (trip_id, name)
  select created_trip_id, value from jsonb_array_elements_text(coalesce(expense_category_values, '[]'::jsonb));
  insert into public.destination_categories (trip_id, name)
  select created_trip_id, value from jsonb_array_elements_text(coalesce(destination_category_values, '[]'::jsonb));

  return created_trip_id;
end;
$$;

create or replace function public.save_trip_data(
  target_trip_id uuid,
  trip_data jsonb,
  expected_updated_at timestamptz default null
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  role_name text;
  current_updated_at timestamptz;
begin
  select t.updated_at into current_updated_at
  from public.trips t
  where t.id = target_trip_id
  for update;
  if not found then
    raise exception 'Trip not found.';
  end if;
  role_name := public.get_trip_role(target_trip_id);
  if role_name is null or role_name = 'viewer' then
    raise exception 'You do not have permission to change this trip.';
  end if;
  if expected_updated_at is not null and current_updated_at is distinct from expected_updated_at then
    raise exception 'This trip changed on another device. Return to My Trips and reopen it before saving again.';
  end if;

  if role_name in ('owner', 'admin') then
    update public.trips
    set name = trip_data #>> '{trip,name}',
        destination = coalesce(trip_data #>> '{trip,destination}', ''),
        description = coalesce(trip_data #>> '{trip,description}', ''),
        cover_photo = coalesce(trip_data #>> '{trip,coverPhoto}', ''),
        start_date = nullif(trip_data #>> '{trip,startDate}', '')::date,
        end_date = nullif(trip_data #>> '{trip,endDate}', '')::date,
        budget = coalesce((trip_data #>> '{trip,budget}')::bigint, 0),
        currency = coalesce(nullif(trip_data #>> '{trip,currency}', ''), 'PHP')
    where id = target_trip_id;

    insert into public.participants (id, trip_id, name, email, color)
    select x.id, target_trip_id, x.name, coalesce(x.email, ''), coalesce(x.color, '#91a6b0')
    from jsonb_to_recordset(coalesce(trip_data -> 'participants', '[]'::jsonb)) as x(id text, name text, email text, color text)
    on conflict (id) do update
      set name = excluded.name, email = excluded.email, color = excluded.color
      where participants.trip_id = target_trip_id;

    delete from public.expense_categories where trip_id = target_trip_id;
    insert into public.expense_categories (trip_id, name)
    select target_trip_id, value from jsonb_array_elements_text(coalesce(trip_data -> 'expenseCategories', '[]'::jsonb));
    delete from public.destination_categories where trip_id = target_trip_id;
    insert into public.destination_categories (trip_id, name)
    select target_trip_id, value from jsonb_array_elements_text(coalesce(trip_data -> 'destinationCategories', '[]'::jsonb));
  end if;

  insert into public.destinations (
    id, trip_id, name, type, location, map_url, visit_date, visit_time, budget, notes, reminder, photo, activities, position
  )
  select x.id, target_trip_id, x.name, coalesce(x.type, 'Other'), coalesce(x.location, ''),
    coalesce(x."mapUrl", ''), nullif(x."date", '')::date, nullif(x."time", '')::time,
    coalesce(x.budget, 0), coalesce(x.notes, ''), coalesce(x.reminder, ''), coalesce(x.photo, ''),
    coalesce(x.activities, '[]'::jsonb), coalesce(x."order", 0)
  from jsonb_to_recordset(coalesce(trip_data -> 'destinations', '[]'::jsonb)) as x(
    id text, name text, type text, location text, "mapUrl" text, "date" text, "time" text,
    budget bigint, notes text, reminder text, photo text, activities jsonb, "order" integer
  )
  on conflict (id) do update set
    name = excluded.name, type = excluded.type, location = excluded.location,
    map_url = excluded.map_url, visit_date = excluded.visit_date, visit_time = excluded.visit_time,
    budget = excluded.budget, notes = excluded.notes, reminder = excluded.reminder,
    photo = excluded.photo, activities = excluded.activities, position = excluded.position
  where destinations.trip_id = target_trip_id;

  delete from public.itinerary_items where trip_id = target_trip_id;
  insert into public.itinerary_items (id, trip_id, destination_id, title, starts_at, position)
  select d.id || '-activity-' || activity.ordinality::text, target_trip_id, d.id,
    activity.title,
    case when d.visit_date is null then null
      else (d.visit_date + coalesce(d.visit_time, '00:00'::time)) at time zone 'UTC'
    end,
    (d.position * 100) + activity.ordinality::integer
  from public.destinations d
  cross join lateral jsonb_array_elements_text(d.activities) with ordinality as activity(title, ordinality)
  where d.trip_id = target_trip_id;

  if role_name in ('owner', 'admin') then
    insert into public.contributions (id, trip_id, participant_id, amount, payment_date, method, status, notes)
    select x.id, target_trip_id, x."participantId", x.amount, x."date"::date, coalesce(x.method, 'Cash'), x.status, coalesce(x.notes, '')
    from jsonb_to_recordset(coalesce(trip_data -> 'payments', '[]'::jsonb)) as x(
      id text, "participantId" text, amount bigint, "date" text, method text, status text, notes text
    )
    on conflict (id) do update set participant_id = excluded.participant_id, amount = excluded.amount,
      payment_date = excluded.payment_date, method = excluded.method, status = excluded.status, notes = excluded.notes
    where contributions.trip_id = target_trip_id;

    insert into public.settlements (id, trip_id, from_participant_id, to_participant_id, amount, settlement_date, status)
    select x.id, target_trip_id, x."from", x."to", x.amount, x."date"::date, coalesce(x.status, 'paid')
    from jsonb_to_recordset(coalesce(trip_data -> 'settlements', '[]'::jsonb)) as x(
      id text, "from" text, "to" text, amount bigint, "date" text, status text
    )
    on conflict (id) do update set from_participant_id = excluded.from_participant_id,
      to_participant_id = excluded.to_participant_id, amount = excluded.amount,
      settlement_date = excluded.settlement_date, status = excluded.status
    where settlements.trip_id = target_trip_id;
  end if;

  insert into public.expenses (id, trip_id, title, amount, category, paid_by, destination_id, expense_date, split_type, notes)
  select x.id, target_trip_id, x.title, x.amount, x.category, nullif(x."paidBy", ''), nullif(x."destinationId", ''),
    x."date"::date, x."splitType", coalesce(x.notes, '')
  from jsonb_to_recordset(coalesce(trip_data -> 'expenses', '[]'::jsonb)) as x(
    id text, title text, amount bigint, category text, "paidBy" text, "destinationId" text,
    "date" text, "splitType" text, notes text
  )
  on conflict (id) do update set title = excluded.title, amount = excluded.amount, category = excluded.category,
    paid_by = excluded.paid_by, destination_id = excluded.destination_id, expense_date = excluded.expense_date,
    split_type = excluded.split_type, notes = excluded.notes
  where expenses.trip_id = target_trip_id;

  delete from public.expense_splits where trip_id = target_trip_id;
  insert into public.expense_splits (expense_id, trip_id, participant_id, amount, percentage)
  select x.expense_id, target_trip_id, x.participant_id, x.amount, x.percentage
  from jsonb_to_recordset(coalesce(trip_data -> 'expenseSplits', '[]'::jsonb)) as x(
    expense_id text, participant_id text, amount bigint, percentage numeric
  );

  delete from public.expenses e
  where e.trip_id = target_trip_id
    and not exists (
      select 1 from jsonb_to_recordset(coalesce(trip_data -> 'expenses', '[]'::jsonb)) as x(id text)
      where x.id = e.id
    );
  delete from public.destinations d
  where d.trip_id = target_trip_id
    and not exists (
      select 1 from jsonb_to_recordset(coalesce(trip_data -> 'destinations', '[]'::jsonb)) as x(id text)
      where x.id = d.id
    );

  if role_name in ('owner', 'admin') then
    delete from public.contributions c
    where c.trip_id = target_trip_id
      and not exists (
        select 1 from jsonb_to_recordset(coalesce(trip_data -> 'payments', '[]'::jsonb)) as x(id text)
        where x.id = c.id
      );
    delete from public.settlements s
    where s.trip_id = target_trip_id
      and not exists (
        select 1 from jsonb_to_recordset(coalesce(trip_data -> 'settlements', '[]'::jsonb)) as x(id text)
        where x.id = s.id
      );
    delete from public.participants p
    where p.trip_id = target_trip_id
      and not exists (
        select 1 from jsonb_to_recordset(coalesce(trip_data -> 'participants', '[]'::jsonb)) as x(id text)
        where x.id = p.id
      );
  end if;
  update public.trips
  set updated_at = greatest(clock_timestamp(), current_updated_at + interval '1 microsecond')
  where id = target_trip_id
  returning updated_at into current_updated_at;
  return current_updated_at;
end;
$$;

create or replace function public.set_trip_archived(target_trip_id uuid, archive_state boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  role_name text := public.get_trip_role(target_trip_id);
begin
  if role_name is null or role_name not in ('owner', 'admin') then
    raise exception 'Only trip owners and admins can archive trips.';
  end if;
  update public.trips
  set archived = archive_state,
      updated_at = greatest(clock_timestamp(), updated_at + interval '1 microsecond')
  where id = target_trip_id;
  if not found then
    raise exception 'Trip not found.';
  end if;
end;
$$;

create or replace function public.accept_trip_invitation(invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.trip_members
  set user_id = auth.uid(), status = 'accepted'
  where id = invitation_id
    and status = 'pending'
    and lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''));

  if not found then
    raise exception 'This invitation is not available for your account.';
  end if;
end;
$$;

alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.participants enable row level security;
alter table public.destinations enable row level security;
alter table public.itinerary_items enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.contributions enable row level security;
alter table public.settlements enable row level security;
alter table public.expense_categories enable row level security;
alter table public.destination_categories enable row level security;

alter publication supabase_realtime add table public.trips;

create policy "Profiles are visible to their owner" on public.profiles for select using (id = auth.uid());
create policy "Users can update their profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy "Members can view trips" on public.trips for select using (public.can_access_trip(id));
create policy "Invitees can preview invited trips" on public.trips for select using (
  exists (
    select 1 from public.trip_members m
    where m.trip_id = trips.id
      and m.status = 'pending'
      and lower(m.invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);
create policy "Users can create owned trips" on public.trips for insert with check (owner_id = auth.uid());
create policy "Admins can update trips" on public.trips for update using (public.get_trip_role(id) in ('owner', 'admin')) with check (public.get_trip_role(id) in ('owner', 'admin'));
create policy "Owners can delete trips" on public.trips for delete using (public.get_trip_role(id) = 'owner');

create policy "Members can view trip members" on public.trip_members for select
  using (public.can_access_trip(trip_id) or lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', '')));
create policy "Admins can add trip members" on public.trip_members for insert
  with check (public.get_trip_role(trip_id) in ('owner', 'admin'));
create policy "Admins can remove members" on public.trip_members for delete
  using (public.get_trip_role(trip_id) in ('owner', 'admin') or user_id = auth.uid());

create policy "Members can view participants" on public.participants for select using (public.can_access_trip(trip_id));
create policy "Admins can change participants" on public.participants for all using (public.get_trip_role(trip_id) in ('owner', 'admin')) with check (public.get_trip_role(trip_id) in ('owner', 'admin'));

create policy "Members can view destinations" on public.destinations for select using (public.can_access_trip(trip_id));
create policy "Editors can change destinations" on public.destinations for all using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "Members can view itinerary items" on public.itinerary_items for select using (public.can_access_trip(trip_id));
create policy "Editors can change itinerary items" on public.itinerary_items for all using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));

create policy "Members can view expenses" on public.expenses for select using (public.can_access_trip(trip_id));
create policy "Editors can change expenses" on public.expenses for all using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "Members can view expense splits" on public.expense_splits for select using (public.can_access_trip(trip_id));
create policy "Editors can change expense splits" on public.expense_splits for all using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));

create policy "Members can view contributions" on public.contributions for select using (public.can_access_trip(trip_id));
create policy "Admins can change contributions" on public.contributions for all using (public.get_trip_role(trip_id) in ('owner', 'admin')) with check (public.get_trip_role(trip_id) in ('owner', 'admin'));
create policy "Members can view settlements" on public.settlements for select using (public.can_access_trip(trip_id));
create policy "Admins can change settlements" on public.settlements for all using (public.get_trip_role(trip_id) in ('owner', 'admin')) with check (public.get_trip_role(trip_id) in ('owner', 'admin'));

create policy "Members can view expense categories" on public.expense_categories for select using (public.can_access_trip(trip_id));
create policy "Admins can change expense categories" on public.expense_categories for all using (public.get_trip_role(trip_id) in ('owner', 'admin')) with check (public.get_trip_role(trip_id) in ('owner', 'admin'));
create policy "Members can view destination categories" on public.destination_categories for select using (public.can_access_trip(trip_id));
create policy "Admins can change destination categories" on public.destination_categories for all using (public.get_trip_role(trip_id) in ('owner', 'admin')) with check (public.get_trip_role(trip_id) in ('owner', 'admin'));

revoke all on public.profiles, public.trips, public.trip_members, public.participants,
  public.destinations, public.itinerary_items, public.expenses, public.expense_splits,
  public.contributions, public.settlements, public.expense_categories,
  public.destination_categories from anon, authenticated;
grant select on public.profiles, public.trips, public.trip_members, public.participants,
  public.destinations, public.itinerary_items, public.expenses, public.expense_splits,
  public.contributions, public.settlements, public.expense_categories,
  public.destination_categories to authenticated;
grant update (full_name, avatar_url, updated_at) on public.profiles to authenticated;
grant delete on public.trips, public.trip_members to authenticated;

revoke all on function public.get_trip_role(uuid) from public;
revoke all on function public.can_access_trip(uuid) from public;
revoke all on function public.can_edit_trip(uuid) from public;
revoke all on function public.create_trip_with_data(jsonb, jsonb, jsonb, jsonb, jsonb) from public;
revoke all on function public.save_trip_data(uuid, jsonb, timestamptz) from public;
revoke all on function public.set_trip_archived(uuid, boolean) from public;
revoke all on function public.accept_trip_invitation(uuid) from public;
revoke all on function public.handle_new_user() from public;
grant execute on function public.get_trip_role(uuid) to authenticated;
grant execute on function public.can_access_trip(uuid) to authenticated;
grant execute on function public.can_edit_trip(uuid) to authenticated;
grant execute on function public.create_trip_with_data(jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.save_trip_data(uuid, jsonb, timestamptz) to authenticated;
grant execute on function public.set_trip_archived(uuid, boolean) to authenticated;
grant execute on function public.accept_trip_invitation(uuid) to authenticated;
