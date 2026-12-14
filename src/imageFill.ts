export type ImageFill = { assetId: string; fit: 'cover' | 'contain' | 'stretch' };
export function validateImageFill(value: unknown): asserts value is ImageFill {
  const v = value as ImageFill;
  if (
    !v ||
    typeof v.assetId !== 'string' ||
    !v.assetId ||
    v.assetId.length > 128 ||
    !['cover', 'contain', 'stretch'].includes(v.fit)
  )
    throw Error('图片填充配置无效');
}
