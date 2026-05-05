// Minimal JSONLogic evaluator — supports the operators we use in trigger_logic.
// Why a custom mini-spec instead of a library: zero deps, auditable in one
// screen, and we control exactly which operators are allowed (no eval, no fn).
//
// Supported: ==, !=, >, >=, <, <=, !, !!, and, or, in, var, missing.
// Unsupported operators throw — fail closed, never silently match.

export type JsonLogicValue = string | number | boolean | null;
export type JsonLogicData = Record<string, JsonLogicValue | JsonLogicValue[]>;
export type JsonLogicAst = JsonLogicValue | JsonLogicValue[] | { [op: string]: JsonLogicAst | JsonLogicAst[] };

export function evaluate(ast: JsonLogicAst, data: JsonLogicData): JsonLogicValue {
  if (ast === null || typeof ast !== 'object') return ast as JsonLogicValue;
  if (Array.isArray(ast)) return (ast as unknown) as JsonLogicValue; // arrays as literals are rare here

  const keys = Object.keys(ast);
  if (keys.length !== 1) throw new Error('jsonlogic: each node must have exactly one operator');
  const op = keys[0];
  const raw = (ast as Record<string, JsonLogicAst | JsonLogicAst[]>)[op];
  const args = (Array.isArray(raw) ? raw : [raw]) as JsonLogicAst[];

  switch (op) {
    case 'var': {
      const key = evaluate(args[0], data);
      const fallback = args.length > 1 ? evaluate(args[1], data) : null;
      if (typeof key !== 'string') throw new Error('jsonlogic: var key must be string');
      const v = data[key];
      return v === undefined ? (fallback as JsonLogicValue) : (v as JsonLogicValue);
    }
    case 'missing': {
      const missing = args.flatMap((a) => {
        const k = evaluate(a, data);
        if (typeof k !== 'string') return [];
        return data[k] === undefined || data[k] === null ? [k] : [];
      });
      return missing as unknown as JsonLogicValue;
    }
    case '==':  return loose(evaluate(args[0], data), evaluate(args[1], data));
    case '!=':  return !loose(evaluate(args[0], data), evaluate(args[1], data));
    case '>':   return num(evaluate(args[0], data)) >  num(evaluate(args[1], data));
    case '>=':  return num(evaluate(args[0], data)) >= num(evaluate(args[1], data));
    case '<':   return num(evaluate(args[0], data)) <  num(evaluate(args[1], data));
    case '<=':  return num(evaluate(args[0], data)) <= num(evaluate(args[1], data));
    case '!':   return !truthy(evaluate(args[0], data));
    case '!!':  return truthy(evaluate(args[0], data));
    case 'and': return args.every((a) => truthy(evaluate(a, data)));
    case 'or':  return args.some((a) => truthy(evaluate(a, data)));
    case 'in': {
      const needle = evaluate(args[0], data);
      const hay = evaluate(args[1], data);
      if (Array.isArray(hay)) return hay.includes(needle as never);
      if (typeof hay === 'string' && typeof needle === 'string') return hay.includes(needle);
      return false;
    }
    default:
      throw new Error(`jsonlogic: unsupported operator "${op}"`);
  }
}

function num(v: JsonLogicValue): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v);
  if (v === null || v === false) return 0;
  if (v === true) return 1;
  return NaN;
}

function loose(a: JsonLogicValue, b: JsonLogicValue): boolean {
  // eslint-disable-next-line eqeqeq
  return a == b;
}

function truthy(v: JsonLogicValue): boolean {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  return Boolean(v);
}
