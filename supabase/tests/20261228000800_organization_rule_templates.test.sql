begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(7);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('69000000-0000-4000-8000-000000000001','authenticated','authenticated','template-president-one@example.test','x',now(),'{}','{}',now(),now()),
 ('69000000-0000-4000-8000-000000000002','authenticated','authenticated','template-member-one@example.test','x',now(),'{}','{}',now(),now()),
 ('69000000-0000-4000-8000-000000000003','authenticated','authenticated','template-president-two@example.test','x',now(),'{}','{}',now(),now()),
 ('69000000-0000-4000-8000-000000000004','authenticated','authenticated','template-vp-one@example.test','x',now(),'{}','{}',now(),now());

insert into public.organizations(id,display_name,verification_status,created_by_account_id) values
 ('79000000-0000-4000-8000-000000000001','Template organization one','verified','69000000-0000-4000-8000-000000000001'),
 ('79000000-0000-4000-8000-000000000002','Template organization two','verified','69000000-0000-4000-8000-000000000003');

insert into public.organization_memberships(organization_id,account_id,joined_on,created_by_account_id) values
 ('79000000-0000-4000-8000-000000000001','69000000-0000-4000-8000-000000000001',current_date,'69000000-0000-4000-8000-000000000001'),
 ('79000000-0000-4000-8000-000000000001','69000000-0000-4000-8000-000000000002',current_date,'69000000-0000-4000-8000-000000000001'),
 ('79000000-0000-4000-8000-000000000001','69000000-0000-4000-8000-000000000004',current_date,'69000000-0000-4000-8000-000000000001'),
 ('79000000-0000-4000-8000-000000000002','69000000-0000-4000-8000-000000000003',current_date,'69000000-0000-4000-8000-000000000003');

insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id) values
 ('79000000-0000-4000-8000-000000000001','69000000-0000-4000-8000-000000000001','president',current_date,'69000000-0000-4000-8000-000000000001'),
 ('79000000-0000-4000-8000-000000000001','69000000-0000-4000-8000-000000000004','vice_president',current_date,'69000000-0000-4000-8000-000000000001'),
 ('79000000-0000-4000-8000-000000000002','69000000-0000-4000-8000-000000000003','president',current_date,'69000000-0000-4000-8000-000000000003');

create temporary table saved_org_template(id uuid);
grant select,insert on saved_org_template to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','69000000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 $$insert into saved_org_template select public.save_organization_rule_template(
 '79000000-0000-4000-8000-000000000001','Format maison','amical',
 pg_catalog.jsonb_build_object('configuration',pg_catalog.jsonb_build_object(
  'categories',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','cat','name','Toutes')),
  'targetTypes',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','type','code','TARGET','name','Cible','category','3d')),
  'targetConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','cfg','targetTypeId','type','code','STD','name','Standard')),
  'targetZones',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','zone','targetTypeId','type','code','KILL','name','Kill','isSpot',false)),
  'scoringRules',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','rule','categoryId','cat','targetTypeId','type','targetZoneId','zone','result','hit','points',20)),
  'shootingFormats',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','format','code','FREE','name','Free Format','arrowsPerShootingUnit',3,'arrowsMode','up_to','stopAfterScoringHit',false,'scoreAggregation','sum','spotCounting',pg_catalog.jsonb_build_object('enabled',false)))
 )) ,null)$$,
 'the Organization President can save a valid private Free Format template'
);
select extensions.is(
 (select pg_catalog.jsonb_array_length(public.list_organization_rule_templates('79000000-0000-4000-8000-000000000001'))),
 1,'the owning Organization can list its template'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69000000-0000-4000-8000-000000000003',true);
select extensions.is(
 (select pg_catalog.jsonb_array_length(public.list_organization_rule_templates('79000000-0000-4000-8000-000000000002'))),
 0,'another Organization sees only its own empty library'
);
select extensions.throws_ok(
 $$select * from public.list_organization_rule_templates('79000000-0000-4000-8000-000000000001')$$,
 '42501',null,'another Organization cannot read the first Organization library'
);
select extensions.throws_ok(
 $$select public.delete_organization_rule_template('79000000-0000-4000-8000-000000000001',(select id from saved_org_template limit 1))$$,
 '42501',null,'another Organization cannot delete the first Organization template'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69000000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select * from public.list_organization_rule_templates('79000000-0000-4000-8000-000000000001')$$,
 '42501',null,'an ordinary member cannot manage Organization templates'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69000000-0000-4000-8000-000000000004',true);
select extensions.throws_ok(
 $$select * from public.list_organization_rule_templates('79000000-0000-4000-8000-000000000001')$$,
 '42501',null,'a Vice-President without active presidential delegation cannot manage templates'
);
reset role;

select * from extensions.finish();
rollback;
