import type { ActivityCourseSnapshot } from "./activity-course-snapshot";

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isActivityCourseSnapshot(value:unknown):value is ActivityCourseSnapshot{
 if(!record(value)||typeof value.id!=="string"||typeof value.activityId!=="string"||
  typeof value.courseId!=="string"||!record(value.course)||!Array.isArray(value.targets)||
  value.targets.length<1||value.targets.length>1000||!record(value.rulesetSnapshot)||
  !record(value.rulesetSnapshot.configuration))return false;
 const course=value.course,configuration=value.rulesetSnapshot.configuration;
 if(typeof course.id!=="string"||typeof course.name!=="string"||
  typeof course.shootingFormatId!=="string"||
  !Array.isArray(configuration.shootingFormats)||
  !configuration.shootingFormats.some((format)=>record(format)&&format.id===course.shootingFormatId))return false;
 if(course.scoringCategoryId!==undefined&&(
  !Array.isArray(configuration.categories)||
  !configuration.categories.some((category)=>record(category)&&category.id===course.scoringCategoryId)
 ))return false;
 const ids=new Set<string>();
 for(const target of value.targets){
  if(!record(target)||!record(target.target)||typeof target.target.id!=="string"||
   typeof target.target.number!=="string"||!["simple","composite"].includes(String(target.target.kind))||
   ids.has(target.target.id)||!Array.isArray(target.components)||!Array.isArray(target.positions)||
   !Array.isArray(target.componentPositions)||!Array.isArray(target.shootingConfigurations))return false;
  ids.add(target.target.id);
  const componentIds=new Set<string>();
  for(const entry of target.components){
   if(!record(entry)||!record(entry.component)||typeof entry.component.id!=="string"||
    componentIds.has(entry.component.id)||entry.component.activityTargetId!==target.target.id)return false;
   componentIds.add(entry.component.id);
  }
  const positionIds=new Set<string>(),positionCodes=new Set<string>();
  for(const position of target.positions){
   if(!record(position)||typeof position.id!=="string"||positionIds.has(position.id)||
    position.activityTargetId!==target.target.id||typeof position.code!=="string"||!position.code.trim()||
    positionCodes.has(position.code.trim().toUpperCase()))return false;
   positionIds.add(position.id);
   positionCodes.add(position.code.trim().toUpperCase());
  }
  const associationIds=new Set<string>();
  for(const association of target.componentPositions){
   if(!record(association)||typeof association.id!=="string"||associationIds.has(association.id)||
    typeof association.targetComponentId!=="string"||!componentIds.has(association.targetComponentId)||
    typeof association.targetPositionId!=="string"||!positionIds.has(association.targetPositionId)||
    !Number.isInteger(association.order)||Number(association.order)<1||
    (association.arrowsAllowed!==undefined&&(!Number.isInteger(association.arrowsAllowed)||Number(association.arrowsAllowed)<1||Number(association.arrowsAllowed)>12)))return false;
   associationIds.add(association.id);
  }
  for(const shooting of target.shootingConfigurations){
   if(!record(shooting)||!record(shooting.configuration)||
    shooting.configuration.activityTargetId!==target.target.id||
    shooting.configuration.shootingFormatId!==course.shootingFormatId||
    (shooting.configuration.arrowsAllowed!==undefined&&(!Number.isInteger(shooting.configuration.arrowsAllowed)||Number(shooting.configuration.arrowsAllowed)<1||Number(shooting.configuration.arrowsAllowed)>12))||
    (shooting.configuration.stopAfterScoringHit!==undefined&&typeof shooting.configuration.stopAfterScoringHit!=="boolean")||
    (shooting.configuration.scoreAggregation!==undefined&&!["sum","first_hit"].includes(String(shooting.configuration.scoreAggregation))))return false;
  }
 }
 return true;
}
