import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);

function isDecimalLike(val: unknown): val is { toNumber: () => number; toString: () => string; d?: unknown } {
  return (
    typeof val === 'object' &&
    val !== null &&
    'd' in val &&
    's' in val &&
    'e' in val &&
    typeof (val as { toNumber?: unknown }).toNumber === 'function'
  );
}

/**
 * Recursively transforms BigInt (money cents) and Prisma Decimal (weights/rates)
 * into clean JSON values compatible with the React POS frontend.
 */
export function serializeFinancialValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;

  if (typeof value === 'bigint') {
    if (value <= MAX_SAFE && value >= MIN_SAFE) {
      return Number(value);
    }
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (isDecimalLike(value)) {
    return Number(value.toString());
  }

  if (Array.isArray(value)) {
    return value.map((item) => serializeFinancialValue(item));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serializeFinancialValue(v);
    }
    return out;
  }

  return value;
}

@Injectable()
export class BigIntSerializerInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => serializeFinancialValue(data)));
  }
}
