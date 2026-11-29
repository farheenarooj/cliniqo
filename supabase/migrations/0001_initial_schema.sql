-- 0001_initial_schema.sql
-- Clinic Appointment Booking System (Cliniqo)

-- Extensions
create extension if not exists btree_gist;
create extension if not exists pgcrypto;

-- Enums
create type user_role as enum ('patient','receptionist','doctor','clinic_admin','super_admin');
create type appt_status as enum ('pending','confirmed','cancelled','completed','no_show','expired');
create type booking_source as enum ('manual','ai','staff');

-- Clinics
create table clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  timezone text not null default 'Asia/Karachi',
  min_notice_minutes int not null default 60,
  max_advance_days int not null default 60,
  cancel_window_hours int not null default 4,
  brand_color text,
  emergency_number text not null default '1122',
  phone text,
  scheduling_provider text not null default 'native',
  created_at timestamptz not null default now()
);

-- Profiles (1:1 with auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  clinic_id uuid references clinics(id),
  role user_role not null default 'patient',
  full_name text,
  phone text,
  created_at timestamptz not null default now()
);

-- Doctors
create table doctors (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  profile_id uuid references profiles(id),
  full_name text not null,
  specialty text not null,
  bio text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on doctors (clinic_id, specialty) where is_active;

-- Services
create table services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  duration_minutes int not null check (duration_minutes between 5 and 480),
  buffer_minutes int not null default 0 check (buffer_minutes >= 0),
  price_minor int,
  is_active boolean not null default true
);

create table doctor_services (
  doctor_id uuid references doctors(id) on delete cascade,
  service_id uuid references services(id) on delete cascade,
  primary key (doctor_id, service_id)
);

-- Weekly recurring availability (clinic-local wall-clock times)
create table availability_rules (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0=Sunday
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);
create index on availability_rules (doctor_id, weekday);

-- One-off blocks (leave, holiday) or extra openings
create table availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  kind text not null check (kind in ('block','extra')),
  reason text,
  check (ends_at > starts_at)
);

-- Patients (separate from auth so guests are supported)
create table patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid references auth.users(id),
  full_name text not null,
  email text,
  phone text,
  email_verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (clinic_id, email)
);

-- Appointments
create table appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  doctor_id uuid not null references doctors(id),
  service_id uuid not null references services(id),
  patient_id uuid not null references patients(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,           -- includes service duration (buffer is NOT stored here)
  blocked_until timestamptz not null,     -- ends_at + buffer; used for overlap protection
  status appt_status not null default 'confirmed',
  source booking_source not null default 'manual',
  reason text,
  manage_token_hash text not null,        -- hash of secure link token
  idempotency_key text,
  google_event_id text,
  conversation_id uuid,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),

  -- THE double-booking guard
  constraint no_overlap exclude using gist (
    doctor_id with =,
    tstzrange(starts_at, blocked_until, '[)') with &&
  ) where (status in ('pending','confirmed'))
);
create index on appointments (clinic_id, starts_at);
create index on appointments (patient_id);
create index on appointments (doctor_id, starts_at);
create unique index on appointments (clinic_id, idempotency_key) where idempotency_key is not null;

-- Google Calendar connections (tokens encrypted at app level)
create table google_connections (
  doctor_id uuid primary key references doctors(id) on delete cascade,
  google_email text not null,
  calendar_id text not null default 'primary',
  refresh_token_enc text not null,
  access_token_enc text,
  access_token_expires_at timestamptz,
  sync_token text,
  watch_channel_id text,
  watch_resource_id text,
  watch_expires_at timestamptz,
  status text not null default 'active',  -- active | revoked | error
  updated_at timestamptz not null default now()
);

-- Side-effect queue (calendar, email, sms)
create table outbox (
  id bigserial primary key,
  kind text not null,                      -- 'gcal_create' | 'gcal_update' | 'gcal_delete' | 'email' | 'sms'
  payload jsonb not null,
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  last_error text,
  done_at timestamptz
);
create index on outbox (run_at) where done_at is null;

-- Reminders sent (idempotency)
create table reminders (
  appointment_id uuid references appointments(id) on delete cascade,
  kind text check (kind in ('24h','2h')),
  sent_at timestamptz not null default now(),
  primary key (appointment_id, kind)
);

-- AI conversations & audit
create table ai_conversations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  patient_id uuid references patients(id),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create table ai_audit_log (
  id bigserial primary key,
  conversation_id uuid not null references ai_conversations(id) on delete cascade,
  tool_name text not null,
  args jsonb,
  result jsonb,
  error text,
  created_at timestamptz not null default now()
);

-- Atomic booking function
create or replace function create_appointment(
  p_clinic uuid, p_doctor uuid, p_service uuid, p_patient uuid,
  p_starts timestamptz, p_reason text, p_source booking_source,
  p_token_hash text, p_conversation uuid, p_idempotency_key text default null
) returns appointments
language plpgsql security definer set search_path = public as $$
declare
  v_dur int; v_buf int; v_row appointments;
begin
  if p_idempotency_key is not null then
    select * into v_row from appointments
    where clinic_id = p_clinic and idempotency_key = p_idempotency_key;
    if found then return v_row; end if;
  end if;

  select duration_minutes, buffer_minutes into v_dur, v_buf
  from services where id = p_service and clinic_id = p_clinic and is_active;
  if not found then raise exception 'SERVICE_NOT_FOUND'; end if;

  if not exists (select 1 from doctor_services where doctor_id = p_doctor and service_id = p_service)
  then raise exception 'DOCTOR_SERVICE_MISMATCH'; end if;

  insert into appointments (clinic_id, doctor_id, service_id, patient_id,
    starts_at, ends_at, blocked_until, source, reason, manage_token_hash, conversation_id, idempotency_key)
  values (p_clinic, p_doctor, p_service, p_patient, p_starts,
    p_starts + make_interval(mins => v_dur),
    p_starts + make_interval(mins => v_dur + v_buf),
    p_source, p_reason, p_token_hash, p_conversation, p_idempotency_key)
  returning * into v_row;

  insert into outbox(kind, payload)
  values ('gcal_create', jsonb_build_object('appointmentId', v_row.id)),
         ('email', jsonb_build_object('appointmentId', v_row.id, 'template', 'confirmation'));

  return v_row;
end $$;

-- Row Level Security (RLS)
alter table clinics enable row level security;
alter table profiles enable row level security;
alter table doctors enable row level security;
alter table services enable row level security;
alter table doctor_services enable row level security;
alter table availability_rules enable row level security;
alter table availability_exceptions enable row level security;
alter table patients enable row level security;
alter table appointments enable row level security;
alter table google_connections enable row level security;
alter table outbox enable row level security;
alter table reminders enable row level security;
alter table ai_conversations enable row level security;
alter table ai_audit_log enable row level security;

-- Helper functions
create function auth_clinic() returns uuid language sql stable as
$$ select clinic_id from profiles where id = auth.uid() $$;
create function auth_role() returns user_role language sql stable as
$$ select role from profiles where id = auth.uid() $$;

-- Public read policies for clinic catalog
create policy clinics_public_read on clinics for select using (true);
create policy doctors_public_read on doctors for select using (is_active = true);
create policy services_public_read on services for select using (is_active = true);
create policy doctor_services_public_read on doctor_services for select using (true);
create policy availability_rules_public_read on availability_rules for select using (true);

-- Staff can see their clinic's appointments
create policy staff_read on appointments for select
using (clinic_id = auth_clinic()
       and auth_role() in ('receptionist','clinic_admin'));

-- Doctors only see their own
create policy doctor_own on appointments for select
using (auth_role() = 'doctor'
       and doctor_id in (select id from doctors where profile_id = auth.uid()));

-- Patients with an account see only their own
create policy patient_own on appointments for select
using (patient_id in (select id from patients where user_id = auth.uid()));

-- Staff modify within clinic
create policy staff_write on appointments for all
using (clinic_id = auth_clinic() and auth_role() in ('receptionist','clinic_admin'))
with check (clinic_id = auth_clinic());
