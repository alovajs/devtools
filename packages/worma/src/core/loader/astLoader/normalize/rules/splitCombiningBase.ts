import type { MaybeSchemaObject, SchemaObject } from '@/type'

const COMBINING_KEYWORDS = ['allOf', 'anyOf', 'oneOf'] as const

// Keywords that describe the schema rather than constrain its type; keep them
// on the outer schema so comments/deprecation stay attached to the final AST.
const METADATA_KEYWORDS = new Set([
  'title',
  'description',
  'summary',
  'default',
  'example',
  'examples',
  'deprecated',
  'readOnly',
  'writeOnly',
  'discriminator',
  'xml',
  'externalDocs',
  '$id',
  '$schema',
  '$comment',
])

/**
 * When a schema declares both local keywords (e.g. `properties`) and combining
 * keywords (`allOf`/`anyOf`/`oneOf`), move the local keywords into an `allOf`
 * branch so the outer schema becomes a pure composition type. This prevents the
 * object forwarder from shadowing the composition keywords (issue #201).
 */
export default function splitCombiningBase(schema: SchemaObject): SchemaObject | void {
  const groups: Array<{ keyword: typeof COMBINING_KEYWORDS[number], items: MaybeSchemaObject[] }> = []
  for (const keyword of COMBINING_KEYWORDS) {
    const items = schema[keyword]
    if (Array.isArray(items) && items.length) {
      groups.push({ keyword, items })
    }
  }
  if (!groups.length) {
    return
  }
  const baseSchema: Record<string, any> = {}
  const metadata: Record<string, any> = {}
  for (const [key, value] of Object.entries(schema)) {
    if ((COMBINING_KEYWORDS as readonly string[]).includes(key)) {
      continue
    }
    if (METADATA_KEYWORDS.has(key)) {
      metadata[key] = value
    }
    else {
      baseSchema[key] = value
    }
  }
  if (!Object.keys(baseSchema).length) {
    return
  }
  if (!baseSchema.type && (baseSchema.properties || baseSchema.additionalProperties)) {
    baseSchema.type = 'object'
  }
  // Multiple combining keywords are kept as an intersection of their parts so
  // anyOf/oneOf precedence does not discard allOf.
  const combiningItems = groups.length === 1 && groups[0].keyword !== 'allOf'
    ? [{ [groups[0].keyword]: groups[0].items } as SchemaObject]
    : groups.flatMap(({ keyword, items }) =>
        keyword === 'allOf' ? items : [{ [keyword]: items } as SchemaObject],
      )
  return {
    ...metadata,
    allOf: [baseSchema as SchemaObject, ...combiningItems],
  }
}
