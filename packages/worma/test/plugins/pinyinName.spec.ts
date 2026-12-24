import { resolve } from 'node:path'
import { pinyinName, toPinyinIdentifier } from '@/plugins/presets/pinyinName'
import { generateWithPlugin } from '../util'

const fixture = resolve(__dirname, '../openapis/chinese_naming_openapi.yaml')

vi.mock('node:fs')
vi.mock('node:fs/promises')

describe('plugins/pinyinName', () => {
  describe('toPinyinIdentifier', () => {
    it('should transliterate Chinese while preserving ASCII parts', () => {
      expect(toPinyinIdentifier('用户56')).toBe('yonghu56')
      expect(toPinyinIdentifier('用户信息')).toBe('yonghuxinxi')
      expect(toPinyinIdentifier('增加pet24')).toBe('zengjiapet24')
      expect(toPinyinIdentifier('User用户')).toBe('useryonghu')
      expect(toPinyinIdentifier('已有Name')).toBe('yiyouname')
      expect(toPinyinIdentifier('User56')).toBe('User56')
    })

    it('should support snake and camel styles', () => {
      expect(toPinyinIdentifier('用户56', 'snake')).toBe('yong_hu_56')
      expect(toPinyinIdentifier('用户56', 'camel')).toBe('yongHu56')
    })

    it('should return empty string when no ASCII transliteration is possible', () => {
      expect(toPinyinIdentifier('🎉')).toBe('')
    })
  })

  it('should generate meaningful and stable interface names from Chinese $ref', async () => {
    const { globalsFile } = await generateWithPlugin(fixture, [pinyinName()])

    expect(globalsFile).toContain('Yonghu56')
    expect(globalsFile).toContain('Yonghuxinxi')
    expect(globalsFile).toContain('Yonghufenyexiangying')
    expect(globalsFile).not.toContain('export interface _56')
    expect(globalsFile).not.toContain('export interface Jbidbchab')
    // 同音/同印 冲突时追加确定性数字后缀
    expect(globalsFile).toContain('Tongyin')
    expect(globalsFile).toContain('Tongyin1')
    // 中文注释与描述仍保留
    expect(globalsFile).toContain('用户编号')
    expect(globalsFile).toContain('获取用户列表')

    // 引用关系更新一致，无悬空 $ref
    expect(globalsFile).toMatch(/Yonghufenyexiangying[\s\S]*Yonghu56/)
    expect(globalsFile).toMatch(/Yonghufenyexiangying[\s\S]*Yonghuxinxi/)
    expect(globalsFile).not.toContain('#/components/schemas/用户')
  })

  it('should transliterate Chinese operationId into API function names', async () => {
    const { apiDefinitionsFile } = await generateWithPlugin(fixture, [pinyinName()])

    expect(apiDefinitionsFile).toContain('chaxunyonghuliebiao')
    expect(apiDefinitionsFile).toContain('huoquyonghuxiangqing')
    expect(apiDefinitionsFile).not.toContain('查询用户列表')
  })

  it('should transliterate Chinese tags into pinyin file/group names', async () => {
    const { apiDefinitionsFile, globalsFile } = await generateWithPlugin(fixture, [pinyinName()])

    expect(apiDefinitionsFile).toContain('yonghuguanli.chaxunyonghuliebiao')
    expect(globalsFile).toContain('yonghuguanli')
    expect(apiDefinitionsFile).not.toContain('用户管理')
    expect(globalsFile).not.toContain('用户管理')
  })

  it('should support customPinyin dictionary and style option', async () => {
    const { globalsFile } = await generateWithPlugin(fixture, [
      pinyinName({ customPinyin: { 重庆: 'chongqing' }, style: 'snake' }),
    ])

    expect(globalsFile).toContain('Yong_hu_56')
    expect(globalsFile).toContain('Chongqing')
  })

  it('should allow disabling individual transliteration scopes', async () => {
    const { globalsFile } = await generateWithPlugin(fixture, [pinyinName({ refName: false })])

    expect(globalsFile).not.toContain('export interface Yonghu56')
    expect(globalsFile).toContain('export interface _56')
  })
})
