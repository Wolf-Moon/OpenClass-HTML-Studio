/** Only complete, literal media URLs. Do not interpret or execute source JavaScript. */
export function mapLiteralMediaURLs(text: string, map: (url: string) => string): string {
  return text.replace(/https?:\/\/[^\s"'`<>\\)（）]+/gi, (url) => {
    try {
      if (
        /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|mp3|wav|ogg|m4a|aac|flac|mp4|webm|html|bin|woff2?|ttf|otf)$/i.test(
          new URL(url).pathname,
        )
      )
        return map(url);
    } catch {}
    return url;
  });
}
