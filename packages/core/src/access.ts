import type { AccessRulesConfig, RoleName, WorkflowState } from "./types.ts";

const permissionsCache = new WeakMap<AccessRulesConfig, Map<RoleName, Set<string>>>();

function resolveRolePermissions(
  rules: AccessRulesConfig,
  role: RoleName,
  visited: Set<RoleName>,
): Set<string> {
  if (visited.has(role)) {
    throw new Error(`Circular role inheritance detected at "${role}"`);
  }
  visited.add(role);

  const def = rules.roles[role];
  const permissions = new Set<string>(def.permissions);
  for (const parentRole of def.inherits) {
    for (const perm of resolveRolePermissions(rules, parentRole, new Set(visited))) {
      permissions.add(perm);
    }
  }
  return permissions;
}

/**
 * Resolves all permissions for a role including inherited roles, guarding against cycles.
 */
export function getEffectivePermissions(
  rules: AccessRulesConfig,
  role: RoleName,
  visited?: Set<RoleName>,
): Set<string> {
  if (visited && visited.size > 0) {
    return resolveRolePermissions(rules, role, visited);
  }
  let ruleCache = permissionsCache.get(rules);
  if (!ruleCache) {
    ruleCache = new Map();
    permissionsCache.set(rules, ruleCache);
  }
  const cached = ruleCache.get(role);
  if (cached) return cached;
  const computed = resolveRolePermissions(rules, role, new Set());
  ruleCache.set(role, computed);
  return computed;
}

export function hasPermission(
  rules: AccessRulesConfig,
  role: RoleName,
  permission: string,
): boolean {
  return getEffectivePermissions(rules, role).has(permission);
}

function matchRoutePattern(pattern: string, path: string): boolean {
  if (pattern.endsWith("/*")) {
    const prefix = pattern.slice(0, -2);
    return path === prefix || path.startsWith(`${prefix}/`);
  }
  return pattern === path;
}

export interface RouteAuthorizationDecision {
  allowed: boolean;
  required_permission?: string;
  matched_pattern?: string;
  reason: string;
}

/**
 * Evaluates whether a role may access an API or Web path based on config/access-rules.json.
 * Fails closed for unmatched API paths when deny_unmatched_api is enabled.
 */
export function authorizeRoute(
  rules: AccessRulesConfig,
  role: RoleName,
  surface: "api" | "web",
  requestPath: string,
): RouteAuthorizationDecision {
  const matchingGate = rules.route_gates.find(
    (gate) => gate.surface === surface && matchRoutePattern(gate.pattern, requestPath),
  );

  if (!matchingGate) {
    if (surface === "api" && rules.default_policy.deny_unmatched_api) {
      return {
        allowed: false,
        reason: `Denied unmatched API route "${requestPath}" under fail-closed default policy.`,
      };
    }
    if (surface === "web" && rules.default_policy.allow_unmatched_public_web) {
      return {
        allowed: true,
        reason: `Allowed public web route "${requestPath}".`,
      };
    }
    return {
      allowed: false,
      reason: `Denied unmatched ${surface} route "${requestPath}".`,
    };
  }

  const allowed = hasPermission(rules, role, matchingGate.required_permission);
  return {
    allowed,
    required_permission: matchingGate.required_permission,
    matched_pattern: matchingGate.pattern,
    reason: allowed
      ? `Role "${role}" satisfies "${matchingGate.required_permission}".`
      : `Role "${role}" lacks "${matchingGate.required_permission}" for "${matchingGate.pattern}".`,
  };
}

/**
 * Validates whether a role can move content between workflow states.
 * Enforces hard invariants: no publishing without complete citations and reviewer sign-off.
 */
export function canTransitionWorkflow(
  rules: AccessRulesConfig,
  role: RoleName,
  fromState: WorkflowState,
  toState: WorkflowState,
  context: { hasAllCitations: boolean; hasReviewerSignoff: boolean },
): { allowed: boolean; reason: string } {
  const transition = rules.workflow.transitions.find(
    (t) => t.from === fromState && t.to === toState,
  );

  if (!transition) {
    return {
      allowed: false,
      reason: `Transition "${fromState}" -> "${toState}" is not permitted.`,
    };
  }
  if (!transition.allowed_roles.includes(role)) {
    return {
      allowed: false,
      reason: `Role "${role}" cannot execute "${fromState}" -> "${toState}".`,
    };
  }
  if (transition.require_citations && !context.hasAllCitations) {
    return {
      allowed: false,
      reason: `Transition "${fromState}" -> "${toState}" requires complete verified citations.`,
    };
  }
  if (transition.require_reviewer_signoff && !context.hasReviewerSignoff) {
    return {
      allowed: false,
      reason: `Transition "${fromState}" -> "${toState}" requires reviewer sign-off.`,
    };
  }

  return { allowed: true, reason: "Transition allowed." };
}
