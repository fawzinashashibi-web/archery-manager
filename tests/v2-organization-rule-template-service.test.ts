import assert from "node:assert/strict";
import test from "node:test";
import {
  deleteOrganizationRuleTemplate,
  listOrganizationRuleTemplates,
  saveOrganizationRuleTemplate,
  type OrganizationRuleTemplate,
} from "../lib/v2/organizations/rule-template-service";

const organizationId = "52000000-0000-4000-8000-000000000051";
const templateId = "52000000-0000-4000-8000-000000000052";
const snapshot = {
  id: templateId, courseId: "course-1", rulesetId: "rules-1", rulesetName: "Format libre",
  rulesetVersion: "1", capturedAt: "2026-12-28T08:00:00.000Z", createdAt: "2026-12-28T08:00:00.000Z",
  configuration: {
    categories: [{ id: "cat", name: "Toutes" }],
    targetTypes: [{ id: "type", code: "3D", name: "Cible 3D", category: "3d" }],
    targetConfigurations: [{ id: "config", targetTypeId: "type", code: "STD", name: "Standard" }],
    targetZones: [{ id: "zone", targetTypeId: "type", code: "KILL", name: "Kill", isSpot: false }],
    scoringRules: [{ id: "rule", categoryId: "cat", targetTypeId: "type", targetZoneId: "zone", result: "hit", points: 20 }],
    shootingFormats: [{
      id: "format", code: "FREE", name: "Free Format", arrowsPerShootingUnit: 3, arrowsMode: "up_to",
      stopAfterScoringHit: false, scoreAggregation: "sum", spotCounting: { enabled: false },
    }],
  },
};
function client(data: unknown, error: {message:string;code?:string}|null = null) {
  const calls: Array<{name:string;args?:Record<string,unknown>}> = [];
  return {
    calls,
    rpc: { rpc: async (name:string,args?:Record<string,unknown>) => {
      calls.push({name,args}); return {data,error};
    } },
  };
}
test("lists and parses templates scoped to one Organization", async () => {
  const c=client([{
    id:templateId,organization_id:organizationId,template_name:"Format libre",regulation:"amical",
    configuration_snapshot:snapshot,created_at:"2026-12-28T08:00:00Z",updated_at:"2026-12-28T08:00:00Z",
  }]);
  const rows=await listOrganizationRuleTemplates(c.rpc,organizationId);
  assert.equal(rows[0].template_name,"Format libre");
  assert.equal(c.calls[0].name,"list_organization_rule_templates");
  assert.deepEqual(c.calls[0].args,{p_organization_id:organizationId});
});
test("rejects malformed or cross-organization template payloads",async()=>{
  await assert.rejects(listOrganizationRuleTemplates(client([{}]).rpc,organizationId));
  await assert.rejects(listOrganizationRuleTemplates(client([]).rpc,"bad-id"));
});
test("saves a named Free Format with an explicit Organization owner",async()=>{
  const c=client(templateId);
  const id=await saveOrganizationRuleTemplate(c.rpc,{
    organizationId,templateName:"  Mon format  ",regulation:"fed-fftl",
    configurationSnapshot:snapshot as unknown as OrganizationRuleTemplate["configuration_snapshot"],
  });
  assert.equal(id,templateId);
  assert.deepEqual(c.calls[0],{name:"save_organization_rule_template",args:{
    p_organization_id:organizationId,p_template_name:"Mon format",p_regulation:"fed-fftl",
    p_configuration_snapshot:snapshot,p_template_id:null,
  }});
});
test("rejects invalid snapshots, labels and IDs before writing",async()=>{
  const c=client(templateId);
  await assert.rejects(saveOrganizationRuleTemplate(c.rpc,{
    organizationId,templateName:" ",regulation:"amical",
    configurationSnapshot:snapshot as unknown as OrganizationRuleTemplate["configuration_snapshot"],
  }));
  await assert.rejects(saveOrganizationRuleTemplate(c.rpc,{
    organizationId,templateName:"Valid",regulation:"amical",
    configurationSnapshot:{...snapshot,configuration:{...snapshot.configuration,scoringRules:[]}} as unknown as OrganizationRuleTemplate["configuration_snapshot"],
  }));
  await assert.rejects(saveOrganizationRuleTemplate(c.rpc,{
    organizationId:"bad-id",templateName:"Valid",regulation:"amical",
    configurationSnapshot:snapshot as unknown as OrganizationRuleTemplate["configuration_snapshot"],
  }));
  assert.equal(c.calls.length,0);
});
test("deletes only through the Organization-scoped RPC",async()=>{
  const c=client(true);
  await deleteOrganizationRuleTemplate(c.rpc,organizationId,templateId);
  assert.deepEqual(c.calls[0],{name:"delete_organization_rule_template",args:{
    p_organization_id:organizationId,p_template_id:templateId,
  }});
  await assert.rejects(deleteOrganizationRuleTemplate(c.rpc,organizationId,"bad-id"));
});
test("surfaces authorization failures from the database",async()=>{
  const c=client(null,{message:"Presidential authority required",code:"42501"});
  await assert.rejects(listOrganizationRuleTemplates(c.rpc,organizationId),
    (error:unknown)=>error instanceof Error && error.message==="Presidential authority required");
});
