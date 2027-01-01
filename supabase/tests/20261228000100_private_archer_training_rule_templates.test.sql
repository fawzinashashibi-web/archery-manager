begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(18);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('69800000-0000-4000-8000-000000000001','authenticated','authenticated','rule-template-one@example.test','x',now(),'{}','{}',now(),now()),
 ('69800000-0000-4000-8000-000000000002','authenticated','authenticated','rule-template-two@example.test','x',now(),'{}','{}',now(),now());

select extensions.ok(
 pg_catalog.to_regclass('public.archer_training_rule_templates') is not null,
 'the private reusable rule template table exists'
);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.list_my_archer_training_rule_templates()','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.save_my_archer_training_rule_template(text,text,jsonb,uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.delete_my_archer_training_rule_template(uuid)','EXECUTE'),
 'authenticated account owners can use the template operations'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.list_my_archer_training_rule_templates()','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.save_my_archer_training_rule_template(text,text,jsonb,uuid)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.delete_my_archer_training_rule_template(uuid)','EXECUTE'),
 'anonymous visitors cannot use private rule template operations'
);

create temporary table saved_template(id uuid);
create temporary table limit_templates(id uuid);
grant select,insert,update on saved_template to authenticated;
grant select,insert,update on limit_templates to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','69800000-0000-4000-8000-000000000001',true);
select extensions.is(
 public.list_my_archer_training_rule_templates(),
 '[]'::jsonb,
 'a new Archer starts with an empty private rule template library'
);
insert into saved_template
select public.save_my_archer_training_rule_template('Mon règlement personnalisé','amical',pg_catalog.jsonb_build_object(
 'id','69800000-0000-4000-8000-000000000010',
 'courseId','template-course',
 'rulesetId','custom-ruleset',
 'rulesetName','Mon règlement personnalisé',
 'rulesetVersion','1',
 'capturedAt','2026-12-28T08:00:00Z',
 'createdAt','2026-12-28T08:00:00Z',
 'configuration',pg_catalog.jsonb_build_object(
  'targetTypes',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','type-3d','code','3D','name','Cible 3D','category','3d')),
  'targetConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','configuration-generic','targetTypeId','type-3d','code','GENERIC','name','Configuration générique')),
  'categories',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','category-all','name','Toutes catégories')),
  'targetZones',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','zone-kill','targetTypeId','type-3d','code','KILL','name','Kill','isSpot',false)),
  'scoringRules',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','rule-kill','categoryId','category-all','targetTypeId','type-3d','targetZoneId','zone-kill','result','hit','points',20)),
  'shootingFormats',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','format-custom','code','CUSTOM','name','Format personnalisé','arrowsPerShootingUnit',2,'arrowsMode','fixed','stopAfterScoringHit',false,'scoreAggregation','sum','spotCounting',pg_catalog.jsonb_build_object('enabled',false)))
 )
),null);
select extensions.is(
 pg_catalog.jsonb_array_length(public.list_my_archer_training_rule_templates()),
 1,
 'the owner can list the template they created'
);
select extensions.throws_ok(
 $test$select public.save_my_archer_training_rule_template(
  'Règle incohérente','amical',
  pg_catalog.jsonb_set(
   public.list_my_archer_training_rule_templates()->0->'configuration_snapshot',
   '{configuration,scoringRules,0,targetTypeId}','"type-inexistant"'::jsonb
  ),null
 )$test$,
 '22023', null, 'the database rejects scoring rules whose target type conflicts with their zone'
);
select extensions.throws_ok(
 $test$select public.save_my_archer_training_rule_template(
  'Format incomplet','amical',
  pg_catalog.jsonb_set(
   public.list_my_archer_training_rule_templates()->0->'configuration_snapshot',
   '{configuration,shootingFormats,0,stopAfterScoringHit}','null'::jsonb
  ),null
 )$test$,
 '22023', null, 'the database rejects shooting formats with missing required behavior flags'
);
select extensions.is(
 public.list_my_archer_training_rule_templates()->0->>'template_name',
 'Mon règlement personnalisé',
 'the saved template name is returned to its owner'
);
select extensions.throws_ok(
 $test$select public.save_my_archer_training_rule_template(
  'Mon règlement personnalisé','amical',
  public.list_my_archer_training_rule_templates()->0->'configuration_snapshot',null
 )$test$,
 '23505', null, 'the owner cannot create two templates with the same name'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69800000-0000-4000-8000-000000000002',true);
select extensions.is(
 pg_catalog.jsonb_array_length(public.list_my_archer_training_rule_templates()),
 0,
 'another Archer cannot discover the first Archer private templates'
);
select extensions.throws_ok(
 $test$select public.delete_my_archer_training_rule_template((select id from saved_template))$test$,
 '42501', null, 'another Archer cannot delete a template they do not own'
);
select extensions.throws_ok(
 $test$select public.save_my_archer_training_rule_template('Intrusion','amical',pg_catalog.jsonb_build_object(
 'id','69800000-0000-4000-8000-000000000010',
 'courseId','template-course',
 'rulesetId','custom-ruleset',
 'rulesetName','Mon règlement personnalisé',
 'rulesetVersion','1',
 'capturedAt','2026-12-28T08:00:00Z',
 'createdAt','2026-12-28T08:00:00Z',
 'configuration',pg_catalog.jsonb_build_object(
  'targetTypes',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','type-3d','code','3D','name','Cible 3D','category','3d')),
  'targetConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','configuration-generic','targetTypeId','type-3d','code','GENERIC','name','Configuration générique')),
  'categories',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','category-all','name','Toutes catégories')),
  'targetZones',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','zone-kill','targetTypeId','type-3d','code','KILL','name','Kill','isSpot',false)),
  'scoringRules',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','rule-kill','categoryId','category-all','targetTypeId','type-3d','targetZoneId','zone-kill','result','hit','points',20)),
  'shootingFormats',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','format-custom','code','CUSTOM','name','Format personnalisé','arrowsPerShootingUnit',2,'arrowsMode','fixed','stopAfterScoringHit',false,'scoreAggregation','sum','spotCounting',pg_catalog.jsonb_build_object('enabled',false)))
 )
),(select id from saved_template))$test$,
 '42501', null, 'another Archer cannot overwrite a template they do not own'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69800000-0000-4000-8000-000000000001',true);
select extensions.is(
 public.save_my_archer_training_rule_template(
  'Mon règlement personnalisé v2','fed-fftl',
  pg_catalog.jsonb_build_object(
 'id','69800000-0000-4000-8000-000000000011',
 'courseId','template-course',
 'rulesetId','custom-ruleset',
 'rulesetName','Mon règlement personnalisé v2',
 'rulesetVersion','2',
 'capturedAt','2026-12-28T09:00:00Z',
 'createdAt','2026-12-28T09:00:00Z',
 'configuration',pg_catalog.jsonb_build_object(
  'targetTypes',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','type-3d','code','3D','name','Cible 3D','category','3d')),
  'targetConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','configuration-generic','targetTypeId','type-3d','code','GENERIC','name','Configuration générique')),
  'categories',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','category-all','name','Toutes catégories')),
  'targetZones',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','zone-kill','targetTypeId','type-3d','code','KILL','name','Kill','isSpot',false)),
  'scoringRules',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','rule-kill','categoryId','category-all','targetTypeId','type-3d','targetZoneId','zone-kill','result','hit','points',20)),
  'shootingFormats',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','format-custom','code','CUSTOM','name','Format personnalisé','arrowsPerShootingUnit',2,'arrowsMode','fixed','stopAfterScoringHit',false,'scoreAggregation','sum','spotCounting',pg_catalog.jsonb_build_object('enabled',false)))
 )
),
  (select id from saved_template)
 ),
 (select id from saved_template),
 'the owner can update a reusable rule template without changing its identity'
);
select extensions.is(
 public.list_my_archer_training_rule_templates()->0->>'template_name',
 'Mon règlement personnalisé v2',
 'the owner sees the updated template version'
);
select extensions.is(
 public.delete_my_archer_training_rule_template((select id from saved_template)),
 true,
 'the owner can delete their reusable template'
);
select extensions.is(
 public.list_my_archer_training_rule_templates(),
 '[]'::jsonb,
 'the deleted template no longer appears in the owner library'
);
insert into limit_templates(id)
select public.save_my_archer_training_rule_template(
 'Modèle limite '||g,'amical',
 pg_catalog.jsonb_build_object(
  'id','69800000-0000-4000-8000-000000000020',
  'courseId','template-course','rulesetId','custom-ruleset',
  'rulesetName','Modèle limite','rulesetVersion','1',
  'capturedAt','2026-12-28T10:00:00Z','createdAt','2026-12-28T10:00:00Z',
  'configuration',pg_catalog.jsonb_build_object(
   'targetTypes',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','type-3d','code','3D','name','Cible 3D','category','3d')),
   'targetConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','configuration-generic','targetTypeId','type-3d','code','GENERIC','name','Configuration générique')),
   'categories',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','category-all','name','Toutes catégories')),
   'targetZones',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','zone-kill','targetTypeId','type-3d','code','KILL','name','Kill','isSpot',false)),
   'scoringRules',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','rule-kill','categoryId','category-all','targetTypeId','type-3d','targetZoneId','zone-kill','result','hit','points',20)),
   'shootingFormats',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','format-custom','code','CUSTOM','name','Format personnalisé','arrowsPerShootingUnit',2,'arrowsMode','fixed','stopAfterScoringHit',false,'scoreAggregation','sum','spotCounting',pg_catalog.jsonb_build_object('enabled',false)))
  )
 ),null
)
from pg_catalog.generate_series(1,50) g;
select extensions.is(
 pg_catalog.jsonb_array_length(public.list_my_archer_training_rule_templates()),
 50,
 'the owner can fill the library up to the 50-template limit'
);
select extensions.throws_ok(
 $test$select public.save_my_archer_training_rule_template(
  'Modèle au-delà de la limite','amical',
  public.list_my_archer_training_rule_templates()->0->'configuration_snapshot',null
 )$test$,
 '22023', null, 'the database rejects a 51st template'
);
reset role;

select * from extensions.finish();
rollback;
