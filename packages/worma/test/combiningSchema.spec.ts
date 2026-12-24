import type { OpenAPIDocument, SchemaObject } from '@/type'
import { astLoader } from '@/core/loader/astLoader'
import { astGenerate, getValue } from '@/core/loader/astLoader/generates'
import normalizer from '@/core/loader/astLoader/normalize'
import { astParse } from '@/core/loader/astLoader/parsers'

function parseAndGenerate(schema: SchemaObject, document: OpenAPIDocument = {} as OpenAPIDocument) {
  const normalized = normalizer.normalize(schema)
  const ast = astParse(normalized, {
    commentType: 'line',
    document,
  })
  return getValue(astGenerate(ast, { commentType: 'line' }), { commentType: 'line' })
}

// (issue #201)
describe('schemas with both local keywords and combining keywords', () => {
  const document: OpenAPIDocument = {
    openapi: '3.2.0',
    info: { title: 'Pagination Test', version: '1.0.0' },
    paths: {},
    components: {
      schemas: {
        User: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'integer' } },
        },
        UserPaginationResponse: {
          type: 'object',
          required: ['list', 'total'],
          properties: {
            list: { type: 'array', items: { $ref: '#/components/schemas/User' } },
            total: { type: 'integer' },
          },
        },
        UserPage: {
          type: 'object',
          required: ['pageNum', 'pageSize', 'pages'],
          properties: {
            pageNum: { type: 'integer' },
            pageSize: { type: 'integer' },
            pages: { type: 'integer' },
          },
          allOf: [{ $ref: '#/components/schemas/UserPaginationResponse' }],
        },
      },
    },
  } as OpenAPIDocument

  it('should preserve both local properties and allOf inherited properties for a referenced schema', async () => {
    const refs: Record<string, string> = {}
    const ast = await astLoader.transformSchema(
      { $ref: '#/components/schemas/UserPage' } as SchemaObject,
      {
        commentType: 'doc',
        document,
        async onReference(referencedAst) {
          if (referencedAst.keyName && !refs[referencedAst.keyName]) {
            refs[referencedAst.keyName] = await astLoader.transformTsStr(referencedAst, {
              shallowDeep: true,
              commentType: 'doc',
              noEnum: true,
              format: true,
              export: true,
            })
          }
        },
      },
    )
    const ts = await astLoader.transformTsStr(ast, {
      shallowDeep: true,
      commentType: 'doc',
      noEnum: true,
      format: true,
      export: true,
    })
    expect(ts).toContain('pageNum: number')
    expect(ts).toContain('pageSize: number')
    expect(ts).toContain('pages: number')
    expect(ts).toContain('UserPaginationResponse')
    expect(refs.UserPaginationResponse).toContain('list: User[]')
    expect(refs.UserPaginationResponse).toContain('total: number')
    expect(refs.User).toContain('id: number')
  })

  it('should generate an intersection containing both local and allOf properties', () => {
    const ts = parseAndGenerate({
      type: 'object',
      required: ['pageNum'],
      properties: { pageNum: { type: 'integer' } },
      allOf: [
        {
          type: 'object',
          required: ['total'],
          properties: { total: { type: 'integer' } },
        },
      ],
    })
    expect(ts).toContain('pageNum: number')
    expect(ts).toContain('total: number')
    expect(ts).toContain(' & ')
  })

  it('should intersect local properties with anyOf/oneOf branches', () => {
    const ts = parseAndGenerate({
      type: 'object',
      properties: { kind: { type: 'string' } },
      anyOf: [
        {
          type: 'object',
          properties: { tag: { type: 'string', const: 'a' }, a: { type: 'string' } },
        },
        {
          type: 'object',
          properties: { tag: { type: 'string', const: 'b' }, b: { type: 'number' } },
        },
      ],
    })
    expect(ts).toContain('kind?: string')
    expect(ts).toContain('a?: string')
    expect(ts).toContain('b?: number')
    expect(ts).toContain(' | ')
    expect(ts).toContain(' & ')
  })

  it('should not degrade type: object with allOf to plain object', () => {
    const ts = parseAndGenerate({
      type: 'object',
      allOf: [
        { type: 'object', properties: { id: { type: 'integer' } } },
      ],
    })
    expect(ts).toContain('id?: number')
    expect(ts).not.toBe('object')
  })

  it('should ignore an empty allOf array and keep local properties', () => {
    const ts = parseAndGenerate({
      type: 'object',
      properties: { pageNum: { type: 'integer' } },
      allOf: [],
    })
    expect(ts).toContain('pageNum?: number')
    expect(ts).not.toContain(' & ')
  })
})
