/** Inspect literal embedded documents without evaluating imported JavaScript. */
export function embeddedDocuments(html: string) {
  const documents: { html: string; raw: string; label: string }[] = [];
  const d = new DOMParser().parseFromString(html, 'text/html');
  const add = (value: string, raw: string) => {
    if (!/(?:<!doctype\s+html|<html[\s>])/i.test(value) || !/<\/html\s*>/i.test(value)) return;
    if (documents.some((x) => x.html === value)) return;
    if (documents.length >= 79) throw Error('内嵌网页超过79个，请拆分来源文件');
    const doc = new DOMParser().parseFromString(value, 'text/html');
    documents.push({
      html: value,
      raw,
      label:
        doc.title ||
        doc.querySelector('h1,h2')?.textContent?.trim() ||
        `内嵌关卡${documents.length + 1}`,
    });
  };
  for (const frame of d.querySelectorAll('iframe[srcdoc]'))
    add(frame.getAttribute('srcdoc') || '', frame.outerHTML);
  for (const script of d.querySelectorAll('script:not([src])')) {
    // Skip comments; accept only complete string literals, never expressions or interpolation.
    // Iterative scanning keeps stack usage constant even for multi-megabyte font/data URLs.
    const text=script.textContent||'';
    for(let pos=0;pos<text.length;){
      if(text.startsWith('//',pos)){const end=text.indexOf('\n',pos+2);pos=end<0?text.length:end+1;continue;}
      if(text.startsWith('/*',pos)){const end=text.indexOf('*/',pos+2);pos=end<0?text.length:end+2;continue;}
      const quote=text[pos];
      if(quote!=='"'&&quote!=="'"&&quote!=='`'){pos++;continue;}
      const start=pos++;let closed=false;
      while(pos<text.length){if(text[pos]==='\\'){pos+=2;continue;}if(text[pos++]===quote){closed=true;break;}}
      if(!closed)continue;
      const raw=text.slice(start,pos);
      if (!['"', "'", '`'].includes(raw[0]) || (raw[0] === '`' && /(?<!\\)\$\{/.test(raw)))
        continue;
      let value: string;
      try {
        value =
          raw[0] === '"'
            ? JSON.parse(raw)
            : raw
                .slice(1, -1)
                .replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[\s\S])/g, (_all, e: string) => {
                  if (/^[ux][0-9a-fA-F]+$/.test(e))
                    return String.fromCharCode(parseInt(e.slice(1), 16));
                  return (
                    (
                      {
                        n: '\n',
                        r: '\r',
                        t: '\t',
                        b: '\b',
                        f: '\f',
                        v: '\v',
                        '0': '\0',
                        '\n': '',
                        '\r\n': '',
                      } as Record<string, string>
                    )[e] ?? e
                  );
                });
      } catch {
        continue;
      }
      add(value, raw);
    }
  }
  return documents;
}
