export const compressionLevels = {
  light: { quality: 0.9, side: 2560, video: 4000000, audio: 128000, ratio: 0.8 },
  balanced: { quality: 0.75, side: 1920, video: 2000000, audio: 96000, ratio: 0.55 },
  small: { quality: 0.55, side: 1280, video: 900000, audio: 64000, ratio: 0.3 },
};
export type CompressionLevel = keyof typeof compressionLevels;
const read = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error('压缩结果读取失败'));
    r.readAsDataURL(blob);
  });
export async function transcode(
  src: string,
  level: CompressionLevel,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const c = compressionLevels[level];
  if (signal.aborted) throw Error('已取消压缩');
  if (src.startsWith('data:image/')) {
    const image = new Image();
    image.src = src;
    await image.decode();
    if (signal.aborted) throw Error('已取消压缩');
    const scale = Math.min(1, c.side / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error('图片编码失败'))),
        'image/webp',
        c.quality,
      ),
    );
    return read(blob);
  }
  if (window.openclass?.nativeMedia) {
    const service = window.openclass.nativeMedia;
    const capabilities = await service('capabilities');
    if (!capabilities.available) throw Error('离线 FFmpeg 运行库尚未安装，未开始实时重录；原素材保持不变');
    const id = crypto.randomUUID();
    const unsubscribe = window.openclass.onMediaProgress?.(value => { if(value.id===id)progress(value.progress); });
    const cancel = () => { void service('cancel',{id}).catch(()=>{}); };
    signal.addEventListener('abort',cancel,{once:true});
    try {
      if(signal.aborted)throw Error('已取消压缩');
      const result = await service('compress',{id,src,level});
      if(signal.aborted)throw Error('已取消压缩');
      return result.src as string;
    } finally { unsubscribe?.();signal.removeEventListener('abort',cancel); }
  }
  const video = src.startsWith('data:video/'),
    mime = video ? 'video/webm;codecs=vp8,opus' : 'audio/webm;codecs=opus';
  if (!MediaRecorder.isTypeSupported(mime))
    throw Error('此浏览器不支持所需WebM编码，请在Electron中压缩');
  const media = document.createElement(video ? 'video' : 'audio') as HTMLVideoElement;
  media.preload = 'auto';
  const cleanup = new AbortController();
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let audio: AudioContext | undefined,
    raf = 0,
    stream: MediaStream | undefined,
    recorder: MediaRecorder | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('读取媒体信息超时')), 20000);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      media.addEventListener('loadedmetadata', done, { once: true });
      media.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          reject(Error('当前引擎不能解码此素材，原文件保留'));
        },
        { once: true },
      );
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(Error('已取消压缩'));
        },
        { once: true, signal: cleanup.signal },
      );
      media.src = src;
      if (media.readyState >= 1) done();
    });
    if (!Number.isFinite(media.duration)) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          dispose();
          reject(Error('无法确定媒体时长，原素材保留'));
        }, 10000);
        const dispose = () => {
          clearTimeout(timer);
          media.removeEventListener('durationchange', check);
          media.removeEventListener('seeked', check);
        };
        const check = () => {
          if (Number.isFinite(media.duration) && media.duration > 0) {
            dispose();
            resolve();
          }
        };
        media.addEventListener('durationchange', check);
        media.addEventListener('seeked', check);
        signal.addEventListener(
          'abort',
          () => {
            dispose();
            reject(Error('已取消压缩'));
          },
          { once: true, signal: cleanup.signal },
        );
        media.currentTime = 1e10;
        check();
      });
      media.currentTime = 0;
    }
    if (!Number.isFinite(media.duration) || media.duration <= 0) throw Error('无法读取媒体时长');
    audio = new AudioContext();
    const source = audio.createMediaElementSource(media),
      dest = audio.createMediaStreamDestination();
    source.connect(dest);
    await audio.resume();
    stream = new MediaStream(dest.stream.getAudioTracks());
    if (video) {
      const scale = Math.min(1, c.side / Math.max(media.videoWidth, media.videoHeight)),
        canvas = document.createElement('canvas');
      canvas.width = Math.max(2, Math.round((media.videoWidth * scale) / 2) * 2);
      canvas.height = Math.max(2, Math.round((media.videoHeight * scale) / 2) * 2);
      const draw = () => {
        canvas.getContext('2d')!.drawImage(media, 0, 0, canvas.width, canvas.height);
        raf = requestAnimationFrame(draw);
      };
      draw();
      for (const t of canvas.captureStream(30).getVideoTracks()) stream.addTrack(t);
    }
    const chunks: Blob[] = [];
    recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: c.video,
      audioBitsPerSecond: c.audio,
    });
    const result = new Promise<Blob>((resolve, reject) => {
      recorder!.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder!.onerror = () => reject(Error('媒体编码失败'));
      media.onerror = () => reject(Error('媒体解码中断'));
      watchdog = setTimeout(
        () => reject(Error('媒体压缩超时，原素材保留')),
        Math.max(30000, media.duration * 2000 + 30000),
      );
      recorder!.onstop = () =>
        signal.aborted
          ? reject(Error('已取消压缩'))
          : resolve(new Blob(chunks, { type: video ? 'video/webm' : 'audio/webm' }));
      media.onended = () => {
        if (recorder!.state !== 'inactive') recorder!.stop();
      };
      media.ontimeupdate = () => progress(media.currentTime / media.duration);
      signal.addEventListener(
        'abort',
        () => {
          media.pause();
          if (recorder!.state !== 'inactive') recorder!.stop();
        },
        { once: true },
      );
    });
    recorder.start(1000);
    await Promise.all([media.play(), result]);
    const blob = await result;
    if (signal.aborted) throw Error('已取消压缩');
    return await read(blob);
  } finally {
    clearTimeout(watchdog);
    cleanup.abort();
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    media.pause();
    media.removeAttribute('src');
    media.load();
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    await audio?.close();
  }
}
