-- Adjuncts may report a board change only during an explicitly active temporary activation.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('68000000-0000-4000-8000-000000000001','authenticated','authenticated','adjunct-president@example.test','x',now(),'{}','{}',now(),now()),
 ('68000000-0000-4000-8000-000000000002','authenticated','authenticated','adjunct-secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('68000000-0000-4000-8000-000000000003','authenticated','authenticated','adjunct-secretary-delegate@example.test','x',now(),'{}','{}',now(),now()),
 ('68000000-0000-4000-8000-000000000004','authenticated','authenticated','adjunct-treasurer@example.test','x',now(),'{}','{}',now(),now()),
 ('68000000-0000-4000-8000-000000000005','authenticated','authenticated','adjunct-treasurer-delegate@example.test','x',now(),'{}','{}',now(),now());

create temporary table adjunct_authority_org(id uuid);
create temporary table adjunct_secretary_assignment(id uuid);
create temporary table adjunct_treasurer_assignment(id uuid);
create temporary table adjunct_secretary_delegation(id uuid);
create temporary table adjunct_treasurer_delegation(id uuid);
grant select,insert on adjunct_authority_org,adjunct_secretary_assignment,adjunct_treasurer_assignment,
 adjunct_secretary_delegation,adjunct_treasurer_delegation to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000001',true);
insert into adjunct_authority_org select public.create_organization('Adjunct activation authority');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,account_id,'active',current_date,'68000000-0000-4000-8000-000000000001'
from adjunct_authority_org
cross join (values
 ('68000000-0000-4000-8000-000000000002'::uuid),
 ('68000000-0000-4000-8000-000000000003'::uuid),
 ('68000000-0000-4000-8000-000000000004'::uuid),
 ('68000000-0000-4000-8000-000000000005'::uuid)
) members(account_id);

set local role authenticated;
select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000001',true);
insert into adjunct_secretary_assignment
select public.assign_organization_application_responsibility((select id from adjunct_authority_org),
 '68000000-0000-4000-8000-000000000002','secretary');
insert into adjunct_treasurer_assignment
select public.assign_organization_application_responsibility((select id from adjunct_authority_org),
 '68000000-0000-4000-8000-000000000004','treasurer');
reset role;

select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000002',true);
insert into public.organization_adjunct_delegations(
 organization_id,titular_assignment_id,adjunct_account_id,assigned_by_account_id,assigned_on
)
select id,(select id from adjunct_secretary_assignment),'68000000-0000-4000-8000-000000000003',
 '68000000-0000-4000-8000-000000000002',current_date from adjunct_authority_org;

insert into adjunct_secretary_delegation
select d.id from public.organization_adjunct_delegations d
where d.organization_id=(select id from adjunct_authority_org)
 and d.adjunct_account_id='68000000-0000-4000-8000-000000000003';

select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000004',true);
insert into public.organization_adjunct_delegations(
 organization_id,titular_assignment_id,adjunct_account_id,assigned_by_account_id,assigned_on
)
select id,(select id from adjunct_treasurer_assignment),'68000000-0000-4000-8000-000000000005',
 '68000000-0000-4000-8000-000000000004',current_date from adjunct_authority_org;

insert into adjunct_treasurer_delegation
select d.id from public.organization_adjunct_delegations d
where d.organization_id=(select id from adjunct_authority_org)
 and d.adjunct_account_id='68000000-0000-4000-8000-000000000005';

select extensions.ok(
 not app_private.has_effective_organization_board_change_reporter_authority(
  (select id from adjunct_authority_org),'68000000-0000-4000-8000-000000000003','secretary_adjunct'
 ),
 'a Secretary Adjunct with only an assigned delegation cannot report before activation'
);
select extensions.ok(
 not app_private.has_effective_organization_board_change_reporter_authority(
  (select id from adjunct_authority_org),'68000000-0000-4000-8000-000000000005','treasurer_adjunct'
 ),
 'a Treasurer Adjunct with only an assigned delegation cannot report before activation'
);

select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000001',true);
insert into public.organization_adjunct_activations(
 delegation_id,activated_by_account_id,activation_reason,starts_at
) values
 ((select id from adjunct_secretary_delegation),'68000000-0000-4000-8000-000000000001',
  'Remplacement temporaire du secrétaire',pg_catalog.statement_timestamp()),
 ((select id from adjunct_treasurer_delegation),'68000000-0000-4000-8000-000000000001',
  'Remplacement temporaire du trésorier',pg_catalog.statement_timestamp());

select extensions.ok(
 app_private.has_effective_organization_board_change_reporter_authority(
  (select id from adjunct_authority_org),'68000000-0000-4000-8000-000000000003','secretary_adjunct'
 ),
 'an activated Secretary Adjunct can report while the activation is effective'
);
select extensions.ok(
 app_private.has_effective_organization_board_change_reporter_authority(
  (select id from adjunct_authority_org),'68000000-0000-4000-8000-000000000005','treasurer_adjunct'
 ),
 'an activated Treasurer Adjunct can report while the activation is effective'
);

select * from extensions.finish();
rollback;
