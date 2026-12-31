import type { LanguageCode } from './languages';

export type TranslationModelFamily = 'hy-mt2' | 'hy-mt3' | 'translategemma' | 'general';

/** Provider prefixes and quantized variants do not change the model's prompt contract. */
export function getTranslationModelFamily(modelName: string): TranslationModelFamily {
  const name = modelName.trim().split('/').pop()?.toLowerCase() || '';
  if (/^(?:hy|hunyuan)-?mt-?2(?:[.\-_:]|$)/.test(name)) return 'hy-mt2';
  if (/^(?:hy|hunyuan)-?mt-?3(?:[.\-_:]|$)/.test(name)) return 'hy-mt3';
  if (/^translate-?gemma(?:[.\-_:]|$)/.test(name)) return 'translategemma';
  return 'general';
}

export const preferredTranslationOutputMode = (modelName: string): 'plain' | 'structured' =>
  getTranslationModelFamily(modelName) === 'general' ? 'structured' : 'plain';

const languageNames: Record<LanguageCode, string> = {
  zh: '简体中文', 'zh-Hant': '繁体中文', yue: '粤语', ja: '日语', en: '英语', ko: '韩语', fr: '法语',
  es: '西班牙语', de: '德语', pt: '葡萄牙语', tr: '土耳其语', ru: '俄语', ar: '阿拉伯语', th: '泰语',
  it: '意大利语', vi: '越南语', ms: '马来语', id: '印尼语', tl: '菲律宾语', hi: '印地语', pl: '波兰语',
  cs: '捷克语', nl: '荷兰语', km: '高棉语', my: '缅甸语', fa: '波斯语', gu: '古吉拉特语', ur: '乌尔都语',
  te: '泰卢固语', mr: '马拉地语', he: '希伯来语', bn: '孟加拉语', ta: '泰米尔语', uk: '乌克兰语',
  bo: '藏语', kk: '哈萨克语', mn: '蒙古语', ug: '维吾尔语',
};
export function hyMT3Prompt(text: string, source: LanguageCode, target: LanguageCode, name: string) {
  const chinese = (lang: string) => ['zh', 'zh-Hant', 'yue'].includes(lang);
  const instruction = chinese(source) || chinese(target)
    ? '将以下文本翻译为' + languageNames[target] + '，注意只需要输出翻译后的结果，不要额外解释：'
    : 'Translate the following text into ' + name + '. Note that you should only output the translated result without any additional explanation:';
  return instruction + '\n\n' + text;
}

export function gemmaLanguage(code: LanguageCode) {
  return code === 'zh' ? 'zh-Hans' : code === 'tl' ? 'fil' : code;
}
