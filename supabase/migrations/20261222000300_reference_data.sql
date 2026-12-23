do $seed$
declare v record;
begin
  for v in select * from (values
  ('BRG-0001', 'Apas'),
  ('BRG-0002', 'Bacayan'),
  ('BRG-0003', 'Banilad'),
  ('BRG-0004', 'Basak Pardo'),
  ('BRG-0005', 'Basak San Nicolas'),
  ('BRG-0006', 'Buhisan'),
  ('BRG-0007', 'Bulacao'),
  ('BRG-0008', 'Busay'),
  ('BRG-0009', 'Calamba'),
  ('BRG-0010', 'Camputhaw'),
  ('BRG-0011', 'Capitol Site'),
  ('BRG-0012', 'Carreta'),
  ('BRG-0013', 'Guadalupe'),
  ('BRG-0014', 'Hipodromo'),
  ('BRG-0015', 'Inayawan'),
  ('BRG-0016', 'Kasambagan'),
  ('BRG-0017', 'Labangon'),
  ('BRG-0018', 'Lahug'),
  ('BRG-0019', 'Luz'),
  ('BRG-0020', 'Mabolo'),
  ('BRG-0021', 'Mambaling'),
  ('BRG-0022', 'Punta Princesa'),
  ('BRG-0023', 'Talamban'),
  ('BRG-0024', 'Tisa'),
  ('BRG-0025', 'Quiot')
  ) as reference(id, name) loop
    insert into public.barangays (id, name) values (v.id, v.name)
      on conflict (id) do nothing;
    if not found and not exists (
      select 1 from public.barangays b where b.id = v.id
        and (b.name = v.name or (v.id = 'BRG-0014' and b.name = 'Hippodromo')
          or (v.id = 'BRG-0025' and b.name = 'Quiot Pardo'))
    ) then
      raise exception 'Reference ID % is already assigned to another name in barangays. Review its existing references.', v.id;
    end if;
  end loop;
end
$seed$;

do $seed$
declare v record;
begin
  for v in select * from (values
  ('MED-0004', 'Losartan 50 mg', 'Tablet', 'Oral medicines', 'tablets'),
  ('MED-0113', 'Losartan 100 mg', 'Unspecified', 'Unspecified', 'units'),
  ('MED-0003', 'Amlodipine 5 mg', 'Tablet', 'Oral medicines', 'tablets'),
  ('MED-0114', 'Amlodipine 10 mg', 'Unspecified', 'Unspecified', 'units'),
  ('MED-0115', 'Atorvastatin 40 mg', 'Unspecified', 'Unspecified', 'units'),
  ('MED-0022', 'Omeprazole 40 mg', 'Capsule', 'Oral medicines', 'capsules'),
  ('MED-0116', 'Aspirin (Philprin) 80 mg', 'Unspecified', 'Unspecified', 'units'),
  ('MED-0117', 'Aspirin (Azper) 80 mg', 'Unspecified', 'Unspecified', 'units'),
  ('MED-0006', 'Cetirizine 10 mg', 'Tablet', 'Oral medicines', 'tablets'),
  ('MED-0118', 'Clopidogrel 75 mg', 'Unspecified', 'Unspecified', 'units'),
  ('MED-0119', 'Multi Vita', 'Unspecified', 'Unspecified', 'units'),
  ('MED-0120', 'Metformin Hydrochloride', 'Unspecified', 'Unspecified', 'units')
  ) as reference(id, name, type, category, unit) loop
    insert into public.medicines (id, name, type, category, unit) values (v.id, v.name, v.type::public.medicine_form, v.category, v.unit)
      on conflict (id) do nothing;
    if not found and not exists (
      select 1 from public.medicines b where b.id = v.id
        and (b.name = v.name)
    ) then
      raise exception 'Reference ID % is already assigned to another name in medicines. Review its existing references.', v.id;
    end if;
  end loop;
end
$seed$;
