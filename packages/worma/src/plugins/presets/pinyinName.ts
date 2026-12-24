import type { ApiPlugin } from '@/helper/config/type'
import type { OpenAPIDocument } from '@/type'
import { pinyin, customPinyin as registerCustomPinyin } from 'pinyin-pro'
import { PluginName } from '@/constant'
import { capitalizeFirstLetter } from '@/utils'

export type PinyinNameStyle = 'none' | 'snake' | 'camel'

export interface PinyinNameOptions {
  /** 拼音音节分隔风格，默认为 'none'（用户56 → yonghu56） */
  style?: PinyinNameStyle
  /** 自定义拼音词典，用于处理多音字或专有名词 */
  customPinyin?: Record<string, string>
  /** 是否转换 schema/$ref 名称，默认 true */
  refName?: boolean
  /** 是否转换 operationId，默认 true */
  operationId?: boolean
  /** 是否转换 tags，默认 true */
  tags?: boolean
}

function hasNonAscii(str: string): boolean {
  return [...str].some(char => (char.codePointAt(0) ?? 0) > 0x7F)
}

const COMPONENT_CONTAINERS = [
  'schemas',
  'responses',
  'parameters',
  'examples',
  'requestBodies',
  'headers',
  'securitySchemes',
  'links',
  'callbacks',
  'pathItems',
] as const

const ROOT_CONTAINERS = [
  'definitions',
  'parameters',
  'responses',
  'securityDefinitions',
] as const

function escapePointer(segment: string) {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1')
}

function unescapePointer(segment: string) {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~')
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** 把含非 ASCII 字符的标识符转写为合法 ASCII 标识符；已是 ASCII 时原样返回 */
export function toPinyinIdentifier(raw: string, style: PinyinNameStyle = 'none'): string {
  if (!hasNonAscii(raw)) {
    return raw
  }
  const parts = pinyin(raw, {
    toneType: 'none',
    type: 'array',
    nonZh: 'consecutive',
    v: true,
  })
    .filter(Boolean)
    .map(part => part.replace(/[^A-Z0-9$]/gi, '').toLowerCase())
    .filter(Boolean)
  if (!parts.length) {
    return ''
  }
  let result: string
  switch (style) {
    case 'snake':
      result = parts.join('_')
      break
    case 'camel':
      result = parts
        .map((part, index) => index === 0 ? part.toLowerCase() : capitalizeFirstLetter(part.toLowerCase()))
        .join('')
      break
    default:
      result = parts.join('')
  }
  return /^\d/.test(result) ? `_${result}` : result
}

function uniqueName(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  let num = 1
  while (used.has(`${base}${num}`)) {
    num += 1
  }
  const candidate = `${base}${num}`
  used.add(candidate)
  return candidate
}

function rewriteRefs(value: any, refMap: Map<string, string>, bareNameMap: Map<string, string>): void {
  if (Array.isArray(value)) {
    value.forEach(item => rewriteRefs(item, refMap, bareNameMap))
    return
  }
  if (!isPlainObject(value)) {
    return
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref' && typeof child === 'string' && child.startsWith('#/')) {
      // 处理指向目标内部子路径的 $ref（如 #/components/schemas/用户/properties/id）
      const segments = child.slice(2).split('/')
      let match = `#/${escapePointer(unescapePointer(segments[0]))}`
      let replaced = match
      let consumed = 1
      for (let i = 1; i < segments.length; i++) {
        const prefix = `${match}/${escapePointer(unescapePointer(segments[i]))}`
        match = prefix
        if (refMap.has(prefix)) {
          replaced = refMap.get(prefix)!
          consumed = i + 1
        }
      }
      if (consumed > 1) {
        const rest = segments.slice(consumed).map(unescapePointer).map(escapePointer).join('/')
        value[key] = rest ? `${replaced}/${rest}` : replaced
      }
    }
    else if (key === 'mapping' && isPlainObject(child)) {
      for (const [k, v] of Object.entries(child)) {
        if (typeof v === 'string' && bareNameMap.has(v)) {
          child[k] = bareNameMap.get(v)
        }
      }
      rewriteRefs(child, refMap, bareNameMap)
    }
    else {
      rewriteRefs(child, refMap, bareNameMap)
    }
  }
}

function transliterateDocument(document: OpenAPIDocument, options: Required<Omit<PinyinNameOptions, 'customPinyin'>>) {
  const { style, refName, operationId, tags } = options
  const refMap = new Map<string, string>()
  const bareNameMap = new Map<string, string>()

  if (refName) {
    const containers: Array<{ object: Record<string, any>, prefix: string }> = []
    const components = document.components
    if (isPlainObject(components)) {
      for (const name of COMPONENT_CONTAINERS) {
        if (isPlainObject((components as any)[name])) {
          containers.push({ object: (components as any)[name], prefix: `#/components/${name}/` })
        }
      }
    }
    for (const name of ROOT_CONTAINERS) {
      if (isPlainObject((document as any)[name])) {
        containers.push({ object: (document as any)[name], prefix: `#/${name}/` })
      }
    }
    for (const { object, prefix } of containers) {
      const used = new Set(Object.keys(object))
      const renames: Array<[string, string]> = []
      for (const key of Object.keys(object).sort()) {
        if (!hasNonAscii(key)) {
          continue
        }
        const transliterated = toPinyinIdentifier(key, style)
        if (!transliterated) {
          continue
        }
        const newKey = uniqueName(transliterated, used)
        if (newKey === key) {
          continue
        }
        renames.push([key, newKey])
        refMap.set(`${prefix}${escapePointer(key)}`, `${prefix}${escapePointer(newKey)}`)
        if (prefix === '#/components/schemas/') {
          bareNameMap.set(key, newKey)
        }
      }
      for (const [oldKey, newKey] of renames) {
        object[newKey] = object[oldKey]
        delete object[oldKey]
      }
    }
    rewriteRefs(document, refMap, bareNameMap)
  }

  if (operationId && isPlainObject(document.paths)) {
    const used = new Set<string>()
    for (const pathItem of Object.values(document.paths)) {
      if (!isPlainObject(pathItem)) {
        continue
      }
      for (const operation of Object.values(pathItem as Record<string, any>).filter(isPlainObject)) {
        if (typeof operation.operationId === 'string') {
          used.add(operation.operationId)
        }
      }
    }
    for (const pathItem of Object.values(document.paths)) {
      if (!isPlainObject(pathItem)) {
        continue
      }
      for (const operation of Object.values(pathItem as Record<string, any>).filter(isPlainObject)) {
        if (typeof operation.operationId !== 'string') {
          continue
        }
        if (!hasNonAscii(operation.operationId)) {
          continue
        }
        const transliterated = toPinyinIdentifier(operation.operationId, style)
        if (transliterated) {
          operation.operationId = uniqueName(transliterated, used)
        }
      }
    }
  }

  if (tags) {
    const used = new Set<string>()
    const tagMap = new Map<string, string>()
    if (Array.isArray(document.tags)) {
      for (const tag of document.tags) {
        if (tag && typeof tag.name === 'string') {
          used.add(tag.name)
        }
      }
    }
    if (isPlainObject(document.paths)) {
      for (const pathItem of Object.values(document.paths)) {
        if (!isPlainObject(pathItem)) {
          continue
        }
        for (const operation of Object.values(pathItem as Record<string, any>).filter(isPlainObject)) {
          if (!Array.isArray(operation.tags)) {
            continue
          }
          for (const tag of operation.tags) {
            if (typeof tag === 'string') {
              used.add(tag)
            }
          }
        }
      }
    }
    const collect = (raw: string) => {
      if (!hasNonAscii(raw) || tagMap.has(raw)) {
        return
      }
      const transliterated = toPinyinIdentifier(raw, style)
      if (transliterated) {
        tagMap.set(raw, uniqueName(transliterated, used))
      }
    }
    if (Array.isArray(document.tags)) {
      document.tags.forEach(tag => tag && typeof tag.name === 'string' && collect(tag.name))
    }
    if (isPlainObject(document.paths)) {
      for (const pathItem of Object.values(document.paths)) {
        if (!isPlainObject(pathItem)) {
          continue
        }
        for (const operation of Object.values(pathItem as Record<string, any>).filter(isPlainObject)) {
          if (Array.isArray(operation.tags)) {
            operation.tags = operation.tags.map((tag: unknown) => typeof tag === 'string' ? (tagMap.get(tag) ?? tag) : tag)
          }
        }
      }
    }
    if (Array.isArray(document.tags)) {
      document.tags.forEach((tag) => {
        if (tag && typeof tag.name === 'string' && tagMap.has(tag.name)) {
          tag.name = tagMap.get(tag.name)!
        }
      })
    }
  }

  return document
}

/**
 * 将 OpenAPI 文档中的中文 schema/$ref、operationId、tags 转写为拼音，
 * 避免在默认标识符规范化中丢失中文而生成 `_56`、哈希串或 `general`。
 * 仅当显式加入 plugins 时生效；summary/description 注释与 URL 路径保持不变。
 */
export function pinyinName(options: PinyinNameOptions = {}): ApiPlugin {
  if (options.customPinyin) {
    registerCustomPinyin(options.customPinyin)
  }
  const resolved: Required<Omit<PinyinNameOptions, 'customPinyin'>> = {
    style: options.style ?? 'none',
    refName: options.refName ?? true,
    operationId: options.operationId ?? true,
    tags: options.tags ?? true,
  }
  return {
    name: PluginName.PINYIN_NAME,
    specParsed({ document }) {
      return transliterateDocument(document, resolved)
    },
  }
}

export default pinyinName
