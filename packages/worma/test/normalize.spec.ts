import type { ArraySchemaObject, SchemaObject } from '@/type'
import normalizer from '@/core/loader/astLoader/normalize'

describe('schema Normalizer', () => {
  describe('validateSchema rule', () => {
    it('should fix invalid type field', () => {
      const schema: SchemaObject = {
        type: {} as any, // invalid type
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('null')
      expect(result.title).toBe('Test')
    })

    it('should remove invalid enum field', () => {
      const schema: SchemaObject = {
        enum: 'invalid' as any, // invalid enum
        type: 'string',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.enum).toBeUndefined()
      expect(result.type).toBe('string')
    })

    it('should handle null const value', () => {
      const schema: SchemaObject = {
        const: null,
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('null')
      expect(result.const).toBe(null)
    })
  })

  describe('normalizeNullType rule', () => {
    it('should convert type: null to type: "null"', () => {
      const schema: SchemaObject = {
        type: null as any,
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('null')
    })

    it('should handle union types with null', () => {
      const schema: SchemaObject = {
        type: ['string', null as any, 'number'],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBeUndefined()
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(3)
      expect((result.anyOf![0] as SchemaObject).type).toBe('string')
      expect((result.anyOf![1] as SchemaObject).type).toBe('number')
      expect((result.anyOf![2] as SchemaObject).type).toBe('null')
    })

    it('should handle array with only null', () => {
      const schema: SchemaObject = {
        type: [null as any],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('null')
    })
  })

  describe('simplifySingleType rule', () => {
    it('should simplify single element type array', () => {
      const schema: SchemaObject = {
        type: ['string'],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('string')
    })
  })

  describe('convertTypeArray rule', () => {
    it('should convert type array to anyOf structure', () => {
      const schema: SchemaObject = {
        type: ['string', 'number'],
        minLength: 5,
        minimum: 0,
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBeUndefined()
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(2)
      expect(result.title).toBe('Test')

      const stringBranch = result.anyOf![0] as SchemaObject
      const numberBranch = result.anyOf![1] as SchemaObject

      expect(stringBranch.type).toBe('string')
      expect(stringBranch.minLength).toBe(5)
      expect(stringBranch.minimum).toBeUndefined()

      expect(numberBranch.type).toBe('number')
      expect(numberBranch.minimum).toBe(0)
      expect(numberBranch.minLength).toBeUndefined()
    })

    it('should handle unknown types by preserving all keywords', () => {
      const schema: SchemaObject = {
        minLength: 5,
        minimum: 0,
        title: 'Test',
      }
      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(2)
      const branch1 = result.anyOf![0] as SchemaObject
      const branch2 = result.anyOf![1] as SchemaObject
      expect(typeof branch1.type).toBe('string')
      expect(typeof branch2.type).toBe('string')
      expect(branch1.type).not.toBe(branch2.type)
      expect(['string', 'number'].includes(branch1.type as string)).toBeTruthy()
      expect(['string', 'number'].includes(branch2.type as string)).toBeTruthy()
      const stringBranch = branch1.type === 'string' ? branch1 : branch2
      const numberBranch = branch1.type === 'number' ? branch1 : branch2
      expect(stringBranch.type).toBe('string')
      expect(stringBranch.minLength).toBe(5)
      expect(stringBranch.minimum).toBeUndefined()
      expect(numberBranch.type).toBe('number')
      expect(numberBranch.minLength).toBeUndefined()
      expect(numberBranch.minimum).toBe(0)
    })

    it('should handle array type with items keyword', () => {
      const schema: SchemaObject = {
        type: ['array', 'string'],
        items: { type: 'string' },
        minLength: 5,
        minItems: 1,
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(2)

      const arrayBranch = result.anyOf![0] as ArraySchemaObject
      const stringBranch = result.anyOf![1] as SchemaObject

      expect(arrayBranch.type).toBe('array')
      expect(arrayBranch.items).toBeDefined()
      expect(arrayBranch.minItems).toBe(1)
      expect(arrayBranch.minLength).toBeUndefined()

      expect(stringBranch.type).toBe('string')
      expect(stringBranch.minLength).toBe(5)
      expect((stringBranch as ArraySchemaObject).items).toBeUndefined()
    })

    it('should assign default items for array branch when items missing', () => {
      const schema: SchemaObject = {
        type: ['array', 'string'],
        minLength: 5,
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(2)

      const arrayBranch = result.anyOf![0] as ArraySchemaObject
      const stringBranch = result.anyOf![1] as SchemaObject

      expect(arrayBranch.type).toBe('array')
      expect(arrayBranch.items).toBeDefined()
      expect((arrayBranch.items as SchemaObject).type).toBeDefined()
      expect(stringBranch.type).toBe('string')
      expect(stringBranch.minLength).toBe(5)
    })

    it('should handle array | null union by injecting default items into array branch (fix #140)', () => {
      const schema: SchemaObject = {
        type: ['array', 'null'] as any,
        title: 'Issue 140',
      }
      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBeUndefined()
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(2)

      const arrayBranch = result.anyOf![0] as ArraySchemaObject
      const nullBranch = result.anyOf![1] as SchemaObject

      expect(arrayBranch.type).toBe('array')
      expect(arrayBranch.items).toBeDefined()
      expect((arrayBranch.items as SchemaObject).type).toBeDefined()
      expect(nullBranch.type).toBe('null')
    })
  })

  describe('mergeAnyOf rule', () => {
    it('should merge anyOf with same types', () => {
      const schema: SchemaObject = {
        anyOf: [
          { type: 'number', minimum: 0 },
          { type: 'string', minLength: 5 },
          { type: 'string', maxLength: 10 },
        ],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toHaveLength(2)
      expect(result.title).toBe('Test')
      const numberBranch = result.anyOf![0] as SchemaObject
      const stringBranch = result.anyOf![1] as SchemaObject
      expect(stringBranch.type).toBe('string')
      expect(stringBranch.minLength).toBe(5)
      expect(stringBranch.maxLength).toBe(10)
      expect(numberBranch.type).toBe('number')
      expect(numberBranch.minimum).toBe(0)
    })

    it('should not merge anyOf with different types', () => {
      const schema: SchemaObject = {
        anyOf: [
          { type: 'string', minLength: 5 },
          { type: 'number', minimum: 0 },
        ],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(2)
    })

    it('should not merge object branches that have different const discriminators', () => {
      // OAuth-style fixture: 4 object branches that differ only in the value of one
      // const/enum field. Merging them would drop the discriminator.  (issue #824)
      const schema: SchemaObject = {
        anyOf: [
          {
            type: 'object',
            properties: {
              grant_type: { type: 'string', const: 'password' },
              username: { type: 'string' },
              password: { type: 'string' },
            },
            required: ['grant_type', 'username', 'password'],
          },
          {
            type: 'object',
            properties: {
              grant_type: { type: 'string', const: 'authorization_code' },
              code: { type: 'string' },
            },
            required: ['grant_type', 'code'],
          },
          {
            type: 'object',
            properties: {
              grant_type: { type: 'string', const: 'refresh_token' },
              refresh_token: { type: 'string' },
            },
            required: ['grant_type', 'refresh_token'],
          },
          {
            type: 'object',
            properties: {
              grant_type: { type: 'string', enum: ['client_credentials', 'device_code'] },
              scope: { type: 'string' },
            },
            required: ['grant_type'],
          },
        ],
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toBeDefined()
      expect(result.anyOf).toHaveLength(4)
    })

    it('should still merge branches when no const/enum discriminator conflict exists', () => {
      const schema: SchemaObject = {
        anyOf: [
          { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] },
          { type: 'object', properties: { a: { type: 'string' }, b: { type: 'number' } }, required: ['a', 'b'] },
        ],
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toBeDefined()
      // two objects of the same type with no discriminator conflict -> merged into 1
      expect(result.anyOf).toHaveLength(1)
      const merged = result.anyOf![0] as SchemaObject
      expect(merged.properties).toBeDefined()
      expect(merged.properties!.a).toBeDefined()
      expect(merged.properties!.b).toBeDefined()
    })

    it('should not merge object branches that have different boolean const discriminators (issue #824)', () => {
      // Toggle-style fixture: two object branches that differ only in the boolean
      // const on the `enabled` field. Merging would collapse the union to a single
      // object and lose the discriminator.
      const schema: SchemaObject = {
        oneOf: [
          {
            type: 'object',
            properties: {
              enabled: { type: 'boolean', const: false },
            },
            required: ['enabled'],
          },
          {
            type: 'object',
            properties: {
              enabled: { type: 'boolean', const: true },
              url: { type: 'string', format: 'uri' },
              apiKey: { type: 'string', minLength: 1 },
            },
            required: ['enabled', 'url', 'apiKey'],
          },
        ],
      }

      const result = normalizer.normalize(schema) as SchemaObject
      // oneOf also goes through mergeAnyOf (preserving the original oneOf array); branch count should stay 2
      expect(result.oneOf).toBeDefined()
      expect(result.oneOf).toHaveLength(2)
    })
  })

  describe('normalizeEnum rule', () => {
    it('should infer type from enum values', () => {
      const schema: SchemaObject = {
        enum: ['a', 'b', 'c'],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('string')
      expect(result.enum).toEqual(['a', 'b', 'c'])
    })

    it('should handle mixed enum types', () => {
      const schema: SchemaObject = {
        enum: ['a', 1, true],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toEqual(['string', 'integer', 'boolean']) // type should not be inferred
      expect(result.enum).toEqual(['a', 1, true])
    })
  })

  describe('inferType rule', () => {
    it('should infer object type from properties', () => {
      const schema: SchemaObject = {
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('object')
    })

    it('should infer array type from items', () => {
      const schema: SchemaObject = {
        items: { type: 'string' },
        minItems: 1,
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('array')
    })

    it('should infer string type from string keywords', () => {
      const schema: SchemaObject = {
        minLength: 5,
        maxLength: 10,
        pattern: '^[a-z]+$',
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('string')
    })

    it('should infer number type from number keywords', () => {
      const schema: SchemaObject = {
        minimum: 0,
        maximum: 100,
        multipleOf: 5,
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('number')
    })
  })

  describe('removeRedundantKeywords rule', () => {
    it('should remove keywords not matching the type', () => {
      const schema: SchemaObject = {
        type: 'string',
        minLength: 5,
        minimum: 0, // not applicable to string
        minItems: 1, // not applicable to string
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.minLength).toBe(5)
      expect(result.minimum).toBeUndefined()
      expect(result.minItems).toBeUndefined()
    })
  })

  describe('handleEmptyType rule', () => {
    it('should set type to null when no type information', () => {
      const schema: SchemaObject = {
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('null')
    })
  })

  describe('complex scenarios', () => {
    it('should handle nested schemas', () => {
      const schema: SchemaObject = {
        type: 'object',
        properties: {
          items: {
            type: ['string', 'number'],
            minLength: 5,
            minimum: 0,
          },
        },
        title: 'Test',
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.type).toBe('object')
      expect(result.properties!.items).toBeDefined()

      const itemsSchema = result.properties!.items as SchemaObject
      expect(itemsSchema.anyOf).toBeDefined()
      expect(itemsSchema.anyOf).toHaveLength(2)
    })

    it('should handle array of schemas', () => {
      const schema: SchemaObject = {
        type: 'array',
        items: {
          type: ['string', null as any],
          minLength: 5,
        },
      }

      const result = normalizer.normalize(schema) as ArraySchemaObject
      expect(result.type).toBe('array')
      expect(result.items).toBeDefined()

      const itemsSchema = result.items as SchemaObject
      expect(itemsSchema.anyOf).toBeDefined()
      expect(itemsSchema.anyOf).toHaveLength(2)
      expect((itemsSchema.anyOf![0] as SchemaObject).type).toBe('string')
      expect((itemsSchema.anyOf![1] as SchemaObject).type).toBe('null')
    })
    it('should support custom type', () => {
      const schema: SchemaObject = {
        type: 'number | string' as any,
        items: {
          type: ['string', null as any],
          minLength: 5,
        },
      }

      const result = normalizer.normalize(schema) as ArraySchemaObject

      expect(result.type).toBe('number | string')
      expect(result.items).not.toBeDefined()
    })
  })

  describe('splitCombiningBase rule', () => {
    it('should extract local object keywords into the first allOf branch (issue #201)', () => {
      const schema: SchemaObject = {
        type: 'object',
        required: ['pageNum'],
        properties: { pageNum: { type: 'integer' } },
        description: 'Paginated result',
        deprecated: true,
        allOf: [{ $ref: '#/components/schemas/UserPaginationResponse' }],
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.properties).toBeUndefined()
      expect(result.type).toBeUndefined()
      expect(result.required).toBeUndefined()
      expect(result.description).toBe('Paginated result')
      expect(result.deprecated).toBe(true)
      expect(result.allOf).toHaveLength(2)
      expect((result.allOf![0] as SchemaObject).properties).toEqual({ pageNum: { type: 'integer' } })
      expect((result.allOf![0] as SchemaObject).required).toEqual(['pageNum'])
      expect((result.allOf![0] as SchemaObject).type).toBe('object')
      expect(result.allOf![1]).toEqual({ $ref: '#/components/schemas/UserPaginationResponse' })

      // Idempotent: normalizing the result should not change it
      expect(normalizer.normalize(result)).toEqual(result)
    })

    it('should wrap anyOf into allOf alongside the local base schema', () => {
      const schema: SchemaObject = {
        properties: { kind: { type: 'string' } },
        anyOf: [{ type: 'string' }, { type: 'number' }],
      }

      const result = normalizer.normalize(schema) as SchemaObject
      expect(result.anyOf).toBeUndefined()
      expect(result.allOf).toHaveLength(2)
      expect((result.allOf![0] as SchemaObject).type).toBe('object')
      expect((result.allOf![1] as SchemaObject).anyOf).toHaveLength(2)
    })

    it('should not change pure composition schemas or empty combining arrays', () => {
      const pure: SchemaObject = {
        allOf: [
          { type: 'object', properties: { a: { type: 'string' } } },
          { type: 'object', properties: { b: { type: 'number' } } },
        ],
      }
      expect(normalizer.normalize(pure)).toEqual(pure)

      const emptyAllOf: SchemaObject = {
        type: 'object',
        properties: { a: { type: 'string' } },
        allOf: [],
      }
      const result = normalizer.normalize(emptyAllOf) as SchemaObject
      expect(result.type).toBe('object')
      expect(result.properties).toEqual({ a: { type: 'string' } })
    })
  })
})
