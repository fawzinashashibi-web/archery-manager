begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

select extensions.ok(
  app_private.is_valid_statutory_board_composition(
    '{"schemaVersion":1,"offices":[{"id":"chair","label":"Présidence collégiale","holderAccountId":null,"source":"custom"}]}'::jsonb
  ),
  'a custom statutory composition without a President office is valid'
);
select extensions.ok(
  not app_private.is_valid_statutory_board_composition(
    '{"schemaVersion":1,"offices":[{"id":"chair","label":"Président","holderAccountId":null,"source":"template"},{"id":"chair","label":"Vice-président","holderAccountId":null,"source":"template"}]}'::jsonb
  ),
  'duplicate statutory office identifiers are rejected'
);
select extensions.ok(
  not app_private.is_valid_statutory_board_composition(
    '{"schemaVersion":1,"offices":[{"id":"chair","label":" ","holderAccountId":null,"source":"custom"}]}'::jsonb
  ),
  'blank statutory office labels are rejected'
);
select extensions.ok(
  not app_private.is_valid_statutory_board_composition(
    '{"schemaVersion":1,"offices":[{"id":"chair","label":"Président","holderAccountId":"not-a-uuid","source":"custom"}]}'::jsonb
  ),
  'invalid holder identifiers are rejected'
);
select extensions.ok(
  not app_private.is_valid_statutory_board_composition(
    '{"schemaVersion":1,"offices":[{"id":"chair","label":"Président","holderAccountId":null,"source":"external"}]}'::jsonb
  ),
  'unsupported office sources are rejected'
);
select * from extensions.finish();
rollback;
