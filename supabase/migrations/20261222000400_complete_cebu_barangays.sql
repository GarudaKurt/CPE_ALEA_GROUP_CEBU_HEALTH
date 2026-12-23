-- Keep existing applicant references when updating the two display names.
update public.barangays set name = 'Hippodromo' where id = 'BRG-0014' and name = 'Hipodromo';
update public.barangays set name = 'Quiot Pardo' where id = 'BRG-0025' and name = 'Quiot';

do $seed$
declare v record;
begin
  for v in select * from (values
  ('BRG-0026', 'Adlaon'),
  ('BRG-0027', 'Agsungot'),
  ('BRG-0028', 'Babag'),
  ('BRG-0029', 'Binaliw'),
  ('BRG-0030', 'Bonbon'),
  ('BRG-0031', 'Budla-an'),
  ('BRG-0032', 'Buot-Taup Pardo'),
  ('BRG-0033', 'Cambinocot'),
  ('BRG-0034', 'Cogon Pardo'),
  ('BRG-0035', 'Cogon Ramos'),
  ('BRG-0036', 'Day-as'),
  ('BRG-0037', 'Duljo'),
  ('BRG-0038', 'Ermita'),
  ('BRG-0039', 'Guba'),
  ('BRG-0040', 'Kalubihan'),
  ('BRG-0041', 'Kalunasan'),
  ('BRG-0042', 'Kamagayan'),
  ('BRG-0043', 'Kinasang-an Pardo'),
  ('BRG-0044', 'Lorega'),
  ('BRG-0045', 'Lusaran'),
  ('BRG-0046', 'Mabini'),
  ('BRG-0047', 'Malubog'),
  ('BRG-0048', 'Pahina Central'),
  ('BRG-0049', 'Pahina San Nicolas'),
  ('BRG-0050', 'Pamutan'),
  ('BRG-0051', 'Pardo'),
  ('BRG-0052', 'Pari-an'),
  ('BRG-0053', 'Paril'),
  ('BRG-0054', 'Pasil'),
  ('BRG-0055', 'Pit-os'),
  ('BRG-0056', 'Pulangbato'),
  ('BRG-0057', 'Pung-ol-Sibugay'),
  ('BRG-0058', 'Sambag I'),
  ('BRG-0059', 'Sambag II'),
  ('BRG-0060', 'San Antonio'),
  ('BRG-0061', 'San Jose'),
  ('BRG-0062', 'San Nicolas Central'),
  ('BRG-0063', 'San Roque'),
  ('BRG-0064', 'Santa Cruz'),
  ('BRG-0065', 'Sapangdaku'),
  ('BRG-0066', 'Sawang Calero'),
  ('BRG-0067', 'Sinsin'),
  ('BRG-0068', 'Sirao'),
  ('BRG-0069', 'Sto. Niño'),
  ('BRG-0070', 'Suba Poblacion'),
  ('BRG-0071', 'Sudlon I'),
  ('BRG-0072', 'Sudlon II'),
  ('BRG-0073', 'T. Padilla'),
  ('BRG-0074', 'Tabunan'),
  ('BRG-0075', 'Tagbao'),
  ('BRG-0076', 'Taptap'),
  ('BRG-0077', 'Tejero'),
  ('BRG-0078', 'Tinago'),
  ('BRG-0079', 'To-ong Pardo'),
  ('BRG-0080', 'Zapatera')
  ) as reference(id, name) loop
    insert into public.barangays (id, name) values (v.id, v.name)
      on conflict (id) do nothing;
    if not found and not exists (
      select 1 from public.barangays b where b.id = v.id
        and (b.name = v.name)
    ) then
      raise exception 'Reference ID % is already assigned to another name in barangays. Review its existing references.', v.id;
    end if;
  end loop;
end
$seed$;
