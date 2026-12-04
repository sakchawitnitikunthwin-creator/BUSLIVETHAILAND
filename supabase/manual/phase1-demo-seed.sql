-- Optional: fictional DEMO data (flagged is_demo). Copy of supabase/seed.sql.
-- Run after phase1-setup.sql. Safe to run more than once.

-- BUS LIVE THAILAND — DEMO seed data
--
-- Everything here is FICTIONAL and flagged is_demo = true. It is NOT Route 80 and NOT any
-- real operator, stop, schedule or vehicle. Stop coordinates are arbitrary points chosen only
-- so the UI has something to render. No GPS positions are seeded: live positions must come
-- from an authorised device, or be written with source = 'SIMULATED'.
--
-- Safe to re-run (fixed ids + ON CONFLICT DO NOTHING).

insert into public.operators (id, slug, display_name, description, status, public_tracking_enabled, is_demo)
values ('00000000-0000-4000-a000-000000000001', 'demo-operator',
        '[DEMO] ผู้ประกอบการสาธิต', 'ข้อมูลจำลองสำหรับทดสอบระบบเท่านั้น ไม่ใช่ผู้ประกอบการจริง',
        'APPROVED', false, true)
on conflict (id) do nothing;

insert into public.operator_private_details (operator_id, legal_name)
values ('00000000-0000-4000-a000-000000000001', '[DEMO] Demo Operator Co., Ltd. (fictional)')
on conflict (operator_id) do nothing;

insert into public.routes (id, operator_id, code, name, description, origin_name, destination_name,
                           transport_mode, province_codes, status, is_demo)
values ('00000000-0000-4000-a000-000000000010', '00000000-0000-4000-a000-000000000001',
        'DEMO-1', '[DEMO] เส้นทางสาธิต', 'เส้นทางจำลองสำหรับทดสอบระบบ ไม่ใช่เส้นทางเดินรถจริง',
        'ต้นทางสาธิต', 'ปลายทางสาธิต', 'BUS', '{TH-10}', 'PUBLISHED', true)
on conflict (id) do nothing;

insert into public.route_directions (id, route_id, operator_id, direction_type, name,
                                     origin_name, destination_name, sort_order)
values ('00000000-0000-4000-a000-000000000020', '00000000-0000-4000-a000-000000000010',
        '00000000-0000-4000-a000-000000000001', 'OUTBOUND', '[DEMO] ขาออก',
        'ต้นทางสาธิต', 'ปลายทางสาธิต', 1)
on conflict (id) do nothing;

insert into public.stops (id, operator_id, name, name_en, latitude, longitude, province_code, is_demo)
values
  ('00000000-0000-4000-a000-000000000031', '00000000-0000-4000-a000-000000000001',
   '[DEMO] ป้ายสาธิต A', '[DEMO] Stop A', 13.7500, 100.5000, 'TH-10', true),
  ('00000000-0000-4000-a000-000000000032', '00000000-0000-4000-a000-000000000001',
   '[DEMO] ป้ายสาธิต B', '[DEMO] Stop B', 13.7550, 100.5050, 'TH-10', true),
  ('00000000-0000-4000-a000-000000000033', '00000000-0000-4000-a000-000000000001',
   '[DEMO] ป้ายสาธิต C', '[DEMO] Stop C', 13.7600, 100.5100, 'TH-10', true)
on conflict (id) do nothing;

insert into public.route_stops (id, direction_id, stop_id, operator_id, sequence)
values
  ('00000000-0000-4000-a000-000000000041', '00000000-0000-4000-a000-000000000020',
   '00000000-0000-4000-a000-000000000031', '00000000-0000-4000-a000-000000000001', 1),
  ('00000000-0000-4000-a000-000000000042', '00000000-0000-4000-a000-000000000020',
   '00000000-0000-4000-a000-000000000032', '00000000-0000-4000-a000-000000000001', 2),
  ('00000000-0000-4000-a000-000000000043', '00000000-0000-4000-a000-000000000020',
   '00000000-0000-4000-a000-000000000033', '00000000-0000-4000-a000-000000000001', 3)
on conflict (id) do nothing;
