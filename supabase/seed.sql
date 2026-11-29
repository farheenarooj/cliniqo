-- seed.sql
-- Default clinic, doctors, services, and availability rules for City Care Clinic

with clinic_ins as (
  insert into clinics (id, name, slug, timezone, min_notice_minutes, max_advance_days, cancel_window_hours, emergency_number, phone)
  values (
    '11111111-1111-4111-8111-111111111111',
    'City Care Clinic',
    'city-care',
    'Asia/Karachi',
    60,
    60,
    4,
    '1122',
    '+92 21 3555 0140'
  )
  on conflict (slug) do update set name = excluded.name
  returning id
),
doc_ayesha as (
  insert into doctors (id, clinic_id, full_name, specialty, bio)
  values (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111111',
    'Dr. Ayesha Khan',
    'Dermatology',
    'Consultant Dermatologist, 10 years clinical experience.'
  )
  on conflict (id) do nothing
  returning id
),
doc_bilal as (
  insert into doctors (id, clinic_id, full_name, specialty, bio)
  values (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111111',
    'Dr. Bilal Ahmed',
    'General Medicine',
    'Family and internal medicine physician.'
  )
  on conflict (id) do nothing
  returning id
),
doc_sara as (
  insert into doctors (id, clinic_id, full_name, specialty, bio)
  values (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111111',
    'Dr. Sara Malik',
    'Pediatrics',
    'Pediatric care and routine child wellness.'
  )
  on conflict (id) do nothing
  returning id
)
insert into services (id, clinic_id, name, duration_minutes, buffer_minutes, price_minor)
values
  ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111111', 'Dermatology Consultation', 20, 5, 350000),
  ('33333333-3333-4333-8333-333333333302', '11111111-1111-4111-8111-111111111111', 'General Checkup', 20, 5, 250000),
  ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111111', 'Pediatric Consultation', 25, 5, 300000),
  ('33333333-3333-4333-8333-333333333304', '11111111-1111-4111-8111-111111111111', 'Follow-up Visit', 15, 0, 150000)
on conflict (id) do nothing;

insert into doctor_services (doctor_id, service_id) values
  ('22222222-2222-4222-8222-222222222201', '33333333-3333-4333-8333-333333333301'),
  ('22222222-2222-4222-8222-222222222201', '33333333-3333-4333-8333-333333333304'),
  ('22222222-2222-4222-8222-222222222202', '33333333-3333-4333-8333-333333333302'),
  ('22222222-2222-4222-8222-222222222202', '33333333-3333-4333-8333-333333333304'),
  ('22222222-2222-4222-8222-222222222203', '33333333-3333-4333-8333-333333333303'),
  ('22222222-2222-4222-8222-222222222203', '33333333-3333-4333-8333-333333333304')
on conflict do nothing;

-- Mon-Fri (1..5): 09:00-13:00 and 16:00-20:00, Sat (6): 10:00-14:00
insert into availability_rules (doctor_id, weekday, start_time, end_time)
select d.id, w.day, s.start_t, s.end_t
from (values
  ('22222222-2222-4222-8222-222222222201'::uuid),
  ('22222222-2222-4222-8222-222222222202'::uuid),
  ('22222222-2222-4222-8222-222222222203'::uuid)
) as d(id)
cross join (values (1),(2),(3),(4),(5)) as w(day)
cross join (values ('09:00'::time, '13:00'::time), ('16:00'::time, '20:00'::time)) as s(start_t, end_t);

insert into availability_rules (doctor_id, weekday, start_time, end_time)
select d.id, 6, '10:00'::time, '14:00'::time
from (values
  ('22222222-2222-4222-8222-222222222201'::uuid),
  ('22222222-2222-4222-8222-222222222202'::uuid),
  ('22222222-2222-4222-8222-222222222203'::uuid)
) as d(id);
