import { buildSchema, parse, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { queryLimits } from './query-limits';

const schema = buildSchema(`
  type Node { id: ID! child: Node }
  type Query { me: Node job(id: ID): Node }
`);
const limits = { aliases: 2, rootFields: 3, depth: 3 };
const errors = (query: string) =>
  validate(schema, parse(query), queryLimits(limits)).map((e) => e.message);

describe('query limits', () => {
  it('lets normal requests through', () => {
    expect(errors('{ me { id child { id } } job(id: "1") { id } }')).toEqual([]);
    expect(errors('{ a: job(id: "1") { id } b: job(id: "2") { id } }')).toEqual([]);
  });

  it('refuses too many renamed copies of a field', () => {
    expect(errors('{ a: me { id } b: me { id } c: me { id } }')).toEqual([
      'Too many renamed fields in one request (at most 2)',
    ]);
  });

  it('refuses too many questions at the top', () => {
    expect(errors('{ me { id } job { id } me { id } job { id } }')).toEqual([
      'Too many questions in one request (at most 3)',
    ]);
  });

  it('refuses requests nested too deep', () => {
    expect(errors('{ me { child { child { id } } } }')).toEqual([
      'The request is nested too deep (at most 3 levels)',
    ]);
  });
});
