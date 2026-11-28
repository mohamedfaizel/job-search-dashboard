import type { ASTVisitor, ValidationContext, ValidationRule } from 'graphql';
import { GraphQLError, Kind } from 'graphql';

/** The app's own requests stay far below these; a script asking 3,000 times in one go doesn't. */
export const LIMITS = {
  /** Renamed copies of a field (`a1: job(...) a2: job(...)`) in one request. */
  aliases: 15,
  /** Things asked at the top of one request (`me`, `jobsPage`, …). */
  rootFields: 25,
  /** How deep fields may sit inside each other. */
  depth: 12,
};

type Limits = typeof LIMITS;

/**
 * GraphQL checks every request against these before running it. Without them one request could
 * repeat an expensive question (a link check, an AI run) hundreds of times and get past the
 * per-request limits.
 */
export function queryLimits(limits: Limits = LIMITS): ValidationRule[] {
  return [(context) => limitRule(context, limits)];
}

function limitRule(context: ValidationContext, limits: Limits): ASTVisitor {
  let aliases = 0;
  let depth = 0;
  let deepest = 0;
  const fail = (message: string) => {
    context.reportError(new GraphQLError(message));
  };
  return {
    OperationDefinition: {
      enter(node) {
        aliases = 0;
        depth = 0;
        deepest = 0;
        const roots = node.selectionSet.selections.filter((s) => s.kind === Kind.FIELD).length;
        if (roots > limits.rootFields) {
          fail(`Too many questions in one request (at most ${String(limits.rootFields)})`);
        }
      },
      leave() {
        if (aliases > limits.aliases) {
          fail(`Too many renamed fields in one request (at most ${String(limits.aliases)})`);
        }
        if (deepest > limits.depth) {
          fail(`The request is nested too deep (at most ${String(limits.depth)} levels)`);
        }
      },
    },
    Field: {
      enter(node) {
        if (node.alias) aliases += 1;
        depth += 1;
        deepest = Math.max(deepest, depth);
      },
      leave() {
        depth -= 1;
      },
    },
  };
}
