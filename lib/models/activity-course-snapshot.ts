import type { ActivityCourse } from "./activity-course";
import type { ActivityRulesetSnapshot } from "./activity-ruleset-snapshot";
import type { ActivityTarget } from "./activity-target";
import type { ActivityTargetComponent } from "./activity-target-component";
import type { ActivityTargetComponentPosition } from "./activity-target-component-position";
import type { ActivityTargetPosition } from "./activity-target-position";
import type { ActivityTargetShootingConfiguration } from "./activity-target-shooting-configuration";
import type { ShootingFormat } from "./shooting-format";
import type { TargetConfiguration } from "./target-configuration";
import type { TargetType } from "./target-type";

export type ActivityTargetComponentSnapshot = {
  component: ActivityTargetComponent;
  targetType?: TargetType;
  targetConfiguration?: TargetConfiguration;
};

export type ActivityTargetSnapshot = {
  target: ActivityTarget;
  targetType?: TargetType;
  targetConfiguration?: TargetConfiguration;
  components: ActivityTargetComponentSnapshot[];
  positions: ActivityTargetPosition[];
  componentPositions: ActivityTargetComponentPosition[];
  shootingConfigurations: Array<{
    configuration: ActivityTargetShootingConfiguration;
    shootingFormat?: ShootingFormat;
  }>;
};

/** Version immuable de l'ensemble de la configuration d'un parcours. */
export type ActivityCourseSnapshot = {
  id: string;
  activityId: string;
  courseId: string;
  capturedAt: string;
  createdAt: string;
  course: ActivityCourse;
  rulesetSnapshot?: ActivityRulesetSnapshot;
  targets: ActivityTargetSnapshot[];
};
