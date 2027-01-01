-- pgTAP contract for Organization financial and technical permission boundaries.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(38);
select extensions.is(
 (select (pg_catalog.length(definition)-pg_catalog.length(pg_catalog.replace(definition,'titular.assigned_on <= current_date','')))
   / pg_catalog.length('titular.assigned_on <= current_date')
  from (select pg_catalog.pg_get_functiondef('app_private.has_organization_financial_permission(uuid,text)'::regprocedure) as definition) source),
 2::integer,'both Treasurer and Secretary Adjunct financial permissions require an effective delegation date');


insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('54600000-0000-4000-8000-000000000001','authenticated','authenticated','president-046@example.test','x',now(),'{}','{}',now(),now()),
 ('54600000-0000-4000-8000-000000000002','authenticated','authenticated','secretary-046@example.test','x',now(),'{}','{}',now(),now()),
 ('54600000-0000-4000-8000-000000000003','authenticated','authenticated','treasurer-046@example.test','x',now(),'{}','{}',now(),now()),
 ('54600000-0000-4000-8000-000000000004','authenticated','authenticated','it-046@example.test','x',now(),'{}','{}',now(),now()),
 ('54600000-0000-4000-8000-000000000005','authenticated','authenticated','vice-president-046@example.test','x',now(),'{}','{}',now(),now()),
 ('54600000-0000-4000-8000-000000000006','authenticated','authenticated','secretary-adjunct-046@example.test','x',now(),'{}','{}',now(),now()),
 ('54600000-0000-4000-8000-000000000007','authenticated','authenticated','treasurer-adjunct-046@example.test','x',now(),'{}','{}',now(),now());

create temporary table permission_test_org(id uuid);
create temporary table permission_test_assignments(code text, id uuid);
grant select,insert on permission_test_org,permission_test_assignments to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000001',true);
insert into permission_test_org select public.create_organization('Finance and technical permissions test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,account_id,'active',current_date,'54600000-0000-4000-8000-000000000001'
from permission_test_org
cross join (values
 ('54600000-0000-4000-8000-000000000002'::uuid),
 ('54600000-0000-4000-8000-000000000003'::uuid),
 ('54600000-0000-4000-8000-000000000004'::uuid),
 ('54600000-0000-4000-8000-000000000005'::uuid),
 ('54600000-0000-4000-8000-000000000006'::uuid),
 ('54600000-0000-4000-8000-000000000007'::uuid)
) members(account_id);

set local role authenticated;
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000001',true);
insert into permission_test_assignments
select 'secretary',public.assign_organization_application_responsibility((select id from permission_test_org),'54600000-0000-4000-8000-000000000002','secretary');
insert into permission_test_assignments
select 'treasurer',public.assign_organization_application_responsibility((select id from permission_test_org),'54600000-0000-4000-8000-000000000003','treasurer');
insert into permission_test_assignments
select 'it_manager',public.assign_organization_application_responsibility((select id from permission_test_org),'54600000-0000-4000-8000-000000000004','it_manager');
insert into permission_test_assignments
select 'vice_president',public.assign_organization_application_responsibility((select id from permission_test_org),'54600000-0000-4000-8000-000000000005','vice_president');
reset role;

update public.organizations set verification_status='verified' where id=(select id from permission_test_org);

insert into public.organization_adjunct_delegations(
 organization_id,titular_assignment_id,adjunct_account_id,assigned_by_account_id,assigned_on
)
select (select id from permission_test_org),a.id,'54600000-0000-4000-8000-000000000006','54600000-0000-4000-8000-000000000002',current_date
from permission_test_assignments a where a.code='secretary';
insert into public.organization_adjunct_delegations(
 organization_id,titular_assignment_id,adjunct_account_id,assigned_by_account_id,assigned_on
)
select (select id from permission_test_org),a.id,'54600000-0000-4000-8000-000000000007','54600000-0000-4000-8000-000000000003',current_date
from permission_test_assignments a where a.code='treasurer';

insert into public.organization_adjunct_activations(delegation_id,activated_by_account_id,activation_reason,starts_at)
select d.id,'54600000-0000-4000-8000-000000000001','Absence temporaire du titulaire',pg_catalog.statement_timestamp()
from public.organization_adjunct_delegations d
where d.organization_id=(select id from permission_test_org);

insert into public.organization_presidential_delegations(
 organization_id,vice_president_assignment_id,activation_source,activated_by_account_id,
 activation_reason,starts_at
)
select (select id from permission_test_org),a.id,'president_request',
 '54600000-0000-4000-8000-000000000001','Délégation temporaire de test',pg_catalog.statement_timestamp()
from permission_test_assignments a where a.code='vice_president';

-- President: complete financial and technical authority.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000001',true);
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'collect'),'President may collect');
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'pay'),'President may pay');
select extensions.ok(app_private.has_organization_technical_permission((select id from permission_test_org),'manage_access'),'President may administer entity access');

-- Treasurer: all financial operations, no technical administration.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000003',true);
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'view'),'Treasurer may view finances');
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'manage'),'Treasurer may manage finances');
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'collect'),'Treasurer may collect');
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'pay'),'Treasurer may pay');
select extensions.ok(not app_private.has_organization_technical_permission((select id from permission_test_org),'configure'),'Treasurer has no technical configuration rights');

-- Secretary: financial consultation only.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000002',true);
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'view'),'Secretary may view finances');
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'manage'),'Secretary cannot manage finances');
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'pay'),'Secretary cannot pay');

-- IT Manager: technical operations only; access administration remains under President control.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000004',true);
select extensions.ok(app_private.has_organization_technical_permission((select id from permission_test_org),'view'),'IT Manager may view technical settings');
select extensions.ok(app_private.has_organization_technical_permission((select id from permission_test_org),'operate'),'IT Manager may operate technical services');
select extensions.ok(app_private.has_organization_technical_permission((select id from permission_test_org),'configure'),'IT Manager may configure technical services');
select extensions.ok(not app_private.has_organization_technical_permission((select id from permission_test_org),'manage_access'),'IT Manager cannot independently administer entity access');
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'view'),'IT Manager has no financial access');

-- Activated Secretary Adjunct: Secretary's limited financial consultation only.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000006',true);
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'view'),'Activated Secretary Adjunct may view finances');
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'manage'),'Secretary Adjunct cannot manage finances');

-- Activated Treasurer Adjunct: management but never actual collection/payment.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000007',true);
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'view'),'Activated Treasurer Adjunct may view finances');
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'manage'),'Activated Treasurer Adjunct may manage financial records');
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'collect'),'Treasurer Adjunct cannot collect');
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'pay'),'Treasurer Adjunct cannot pay');

-- Delegated Vice-President inherits presidential authority only while delegation is active.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000005',true);
select extensions.ok(app_private.has_organization_financial_permission((select id from permission_test_org),'pay'),'Delegated Vice-President may pay');
select extensions.ok(app_private.has_organization_technical_permission((select id from permission_test_org),'manage_access'),'Delegated Vice-President may administer entity access');
update public.organization_presidential_delegations
set ends_at=pg_catalog.statement_timestamp() + interval '1 second',
    ended_by_account_id='54600000-0000-4000-8000-000000000001',
    end_reason='Fin de la délégation de test'
where organization_id=(select id from permission_test_org) and ends_at is null;
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'pay'),'Vice-President loses financial authority when delegation ends');
select extensions.ok(not app_private.has_organization_technical_permission((select id from permission_test_org),'manage_access'),'Vice-President loses access administration when delegation ends');

-- Suspending the Organization-space access must immediately revoke every
-- role-derived finance and technical permission without ending the membership.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000001',true);
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000002'),
  'suspend','Test de suspension des permissions financières et techniques');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000003'),
  'suspend','Test de suspension des permissions financières et techniques');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000004'),
  'suspend','Test de suspension des permissions financières et techniques');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000006'),
  'suspend','Test de suspension des permissions financières et techniques');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000007'),
  'suspend','Test de suspension des permissions financières et techniques');

select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000003',true);
select extensions.ok(
  not app_private.has_organization_financial_permission((select id from permission_test_org),'view')
  and not app_private.has_organization_financial_permission((select id from permission_test_org),'collect'),
  'a suspended Treasurer immediately loses all financial permissions'
);
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000002',true);
select extensions.ok(
  not app_private.has_organization_financial_permission((select id from permission_test_org),'view'),
  'a suspended Secretary immediately loses financial consultation'
);
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000004',true);
select extensions.ok(
  not app_private.has_organization_technical_permission((select id from permission_test_org),'operate')
  and not app_private.has_organization_technical_permission((select id from permission_test_org),'configure'),
  'a suspended IT Manager immediately loses technical permissions'
);
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000006',true);
select extensions.ok(
  not app_private.has_organization_financial_permission((select id from permission_test_org),'view'),
  'a suspended Secretary Adjunct immediately loses financial consultation'
);
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000007',true);
select extensions.ok(
  not app_private.has_organization_financial_permission((select id from permission_test_org),'manage'),
  'a suspended Treasurer Adjunct immediately loses financial management'
);
-- Restore the members' space access so the following assertions isolate
-- ended office assignments rather than the independent access suspension.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000001',true);
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000002'),
  'reactivate','Rétablissement avant vérification de fin de fonction');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000003'),
  'reactivate','Rétablissement avant vérification de fin de fonction');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000004'),
  'reactivate','Rétablissement avant vérification de fin de fonction');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000006'),
  'reactivate','Rétablissement avant vérification de fin de fonction');
select public.manage_organization_member_access(
  (select id from permission_test_org),
  (select id from public.organization_memberships where organization_id=(select id from permission_test_org) and account_id='54600000-0000-4000-8000-000000000007'),
  'reactivate','Rétablissement avant vérification de fin de fonction');

select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000001',true);
select extensions.ok(
  app_private.has_organization_financial_permission((select id from permission_test_org),'pay')
  and app_private.has_organization_technical_permission((select id from permission_test_org),'manage_access'),
  'the President retains full authority while other member access is suspended'
);


-- Close temporary adjunct activations and appointments before ending
-- their titular responsibilities, as required by the governance constraints.
update public.organization_adjunct_activations
set ends_at=pg_catalog.statement_timestamp(),
    deactivated_by_account_id='54600000-0000-4000-8000-000000000001',
    deactivation_reason='Fin de suppléance de test'
where delegation_id in (
 select id from public.organization_adjunct_delegations
 where organization_id=(select id from permission_test_org)
);

update public.organization_adjunct_delegations
set status='ended',
    ended_on=current_date,
    ended_by_account_id='54600000-0000-4000-8000-000000000001',
    end_reason='Fin de désignation de test'
where organization_id=(select id from permission_test_org)
  and status='active';

-- Ending an application responsibility must immediately remove its scope.
update public.organization_office_assignments
set status='ended', ended_on=current_date,
    ended_by_account_id='54600000-0000-4000-8000-000000000001',
    end_reason='Fin de fonction de test'
where id=(select id from permission_test_assignments where code='secretary');
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000002',true);
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'view'),'Former Secretary loses financial consultation');

update public.organization_office_assignments
set status='ended', ended_on=current_date,
    ended_by_account_id='54600000-0000-4000-8000-000000000001',
    end_reason='Fin de fonction de test'
where id=(select id from permission_test_assignments where code='treasurer');
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000003',true);
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'collect'),'Former Treasurer loses collection authority');

update public.organization_office_assignments
set status='ended', ended_on=current_date,
    ended_by_account_id='54600000-0000-4000-8000-000000000001',
    end_reason='Fin de fonction de test'
where id=(select id from permission_test_assignments where code='it_manager');
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000004',true);
select extensions.ok(not app_private.has_organization_technical_permission((select id from permission_test_org),'operate'),'Former IT Manager loses technical operation rights');

-- Historical adjunct appointments no longer grant permissions once
-- their temporary activation has been closed.
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000006',true);
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'view'),'Deactivated Secretary Adjunct loses financial consultation');
select set_config('request.jwt.claim.sub','54600000-0000-4000-8000-000000000007',true);
select extensions.ok(not app_private.has_organization_financial_permission((select id from permission_test_org),'manage'),'Deactivated Treasurer Adjunct loses financial management');


select * from extensions.finish();
rollback;
