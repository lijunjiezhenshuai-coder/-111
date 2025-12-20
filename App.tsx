import React, { useState, useRef, useEffect, useCallback } from 'react';
import { generateVoiceover, splitScriptIntoSubtitles } from './services/geminiService';
import { Subtitle, ProcessingStatus, HeaderStyle } from './types';

const App: React.FC = () => {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [script, setScript] = useState<string>('');
  const [headerText, setHeaderText] = useState<string>('江苏兆辉防腐科技 - 自动化工业防腐专家');
  const [headerStyle, setHeaderStyle] = useState<HeaderStyle>({
    fontSize: 42,
    isBold: true,
    isItalic: false,
    color: '#ffffff',
    yPos: 120
  });
  
  const [bgMusic, setBgMusic] = useState<File | null>(null);
  const [bgMusicUrl, setBgMusicUrl] = useState<string | null>(null);
  const [bgMusicVolume, setBgMusicVolume] = useState<number>(0.3);
  const [isOriginalMuted, setIsOriginalMuted] = useState<boolean>(true);
  
  const [voiceoverUrl, setVoiceoverUrl] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [status, setStatus] = useState<ProcessingStatus>(ProcessingStatus.IDLE);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const voiceoverAudioRef = useRef<HTMLAudioElement>(null);
  const bgMusicAudioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const mixedDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const sourceNodesRef = useRef<{
    video?: MediaElementAudioSourceNode;
    voiceover?: MediaElementAudioSourceNode;
    bgm?: MediaElementAudioSourceNode;
  }>({});
  const gainNodesRef = useRef<{
    video?: GainNode;
    bgm?: GainNode;
  }>({});

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const initAudioMixing = useCallback(() => {
    try {
      if (!audioContextRef.current) {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        audioContextRef.current = new AudioContextClass();
        mixedDestinationRef.current = audioContextRef.current.createMediaStreamDestination();
      }
      if (audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume();
      }
    } catch (e) {
      console.error("AudioContext initialization failed", e);
    }
  }, []);

  const connectAudioNodes = useCallback(() => {
    const ctx = audioContextRef.current;
    const dest = mixedDestinationRef.current;
    if (!ctx || !dest || !videoRef.current || !voiceoverAudioRef.current) return;

    // Connect Video Audio
    if (!sourceNodesRef.current.video && videoRef.current) {
      try {
        sourceNodesRef.current.video = ctx.createMediaElementSource(videoRef.current);
        gainNodesRef.current.video = ctx.createGain();
        sourceNodesRef.current.video.connect(gainNodesRef.current.video);
        gainNodesRef.current.video.connect(dest);
        gainNodesRef.current.video.connect(ctx.destination);
      } catch (e) {}
    }
    if (gainNodesRef.current.video) {
      gainNodesRef.current.video.gain.value = isOriginalMuted ? 0 : 1;
    }

    // Connect Voiceover
    if (!sourceNodesRef.current.voiceover && voiceoverUrl && voiceoverAudioRef.current) {
      try {
        sourceNodesRef.current.voiceover = ctx.createMediaElementSource(voiceoverAudioRef.current);
        sourceNodesRef.current.voiceover.connect(dest);
        sourceNodesRef.current.voiceover.connect(ctx.destination);
      } catch (e) {}
    }

    // Connect BGM
    if (!sourceNodesRef.current.bgm && bgMusicUrl && bgMusicAudioRef.current) {
      try {
        sourceNodesRef.current.bgm = ctx.createMediaElementSource(bgMusicAudioRef.current);
        gainNodesRef.current.bgm = ctx.createGain();
        sourceNodesRef.current.bgm.connect(gainNodesRef.current.bgm);
        gainNodesRef.current.bgm.connect(dest);
        gainNodesRef.current.bgm.connect(ctx.destination);
      } catch (e) {}
    }
    if (gainNodesRef.current.bgm) {
      gainNodesRef.current.bgm.gain.value = bgMusicVolume;
    }
  }, [voiceoverUrl, bgMusicUrl, isOriginalMuted, bgMusicVolume]);

  useEffect(() => {
    if (videoFile) {
      const url = URL.createObjectURL(videoFile);
      setVideoUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [videoFile]);

  useEffect(() => {
    if (bgMusic) {
      const url = URL.createObjectURL(bgMusic);
      setBgMusicUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [bgMusic]);

  const handleProcess = async () => {
    if (!script) return alert('请输入脚本内容');
    initAudioMixing();
    
    try {
      setStatus(ProcessingStatus.GENERATING_VOICE);
      const { audioUrl, duration } = await generateVoiceover(script);
      setVoiceoverUrl(audioUrl);
      
      setStatus(ProcessingStatus.GENERATING_SUBTITLES);
      const subs = await splitScriptIntoSubtitles(script, duration);
      setSubtitles(subs);
      
      setStatus(ProcessingStatus.READY);
    } catch (error: any) {
      console.error("Processing Error:", error);
      alert('AI 处理失败: ' + (error.message || '未知错误'));
      setStatus(ProcessingStatus.IDLE);
    }
  };

  const togglePlay = () => {
    initAudioMixing();
    connectAudioNodes();

    if (isPlaying) {
      videoRef.current?.pause();
      voiceoverAudioRef.current?.pause();
      bgMusicAudioRef.current?.pause();
      setIsPlaying(false);
    } else {
      if (videoRef.current && voiceoverAudioRef.current) {
        videoRef.current.play();
        voiceoverAudioRef.current.play();
        bgMusicAudioRef.current?.play();
        setIsPlaying(true);
      }
    }
  };

  const wrapText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
    const chars = text.split('');
    let line = '';
    const lines = [];

    for (let n = 0; n < chars.length; n++) {
      const testLine = line + chars[n];
      const metrics = ctx.measureText(testLine);
      const testWidth = metrics.width;
      if (testWidth > maxWidth && n > 0) {
        lines.push(line);
        line = chars[n];
      } else {
        line = testLine;
      }
    }
    lines.push(line);
    return lines;
  };

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dWidth = 720;
    const dHeight = 1280;
    if (canvas.width !== dWidth) canvas.width = dWidth;
    if (canvas.height !== dHeight) canvas.height = dHeight;

    // Draw Video Background (Object-fit: cover logic)
    const videoAspect = video.videoWidth / video.videoHeight;
    const canvasAspect = dWidth / dHeight;
    let sWidth, sHeight, sx, sy;

    if (videoAspect > canvasAspect) {
      sHeight = video.videoHeight;
      sWidth = video.videoHeight * canvasAspect;
      sx = (video.videoWidth - sWidth) / 2;
      sy = 0;
    } else {
      sWidth = video.videoWidth;
      sHeight = video.videoWidth / canvasAspect;
      sx = 0;
      sy = (video.videoHeight - sHeight) / 2;
    }
    ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, dWidth, dHeight);

    // Draw Header / Slogan
    if (headerText) {
      ctx.font = `${headerStyle.isBold ? 'bold ' : ''}${headerStyle.isItalic ? 'italic ' : ''}${headerStyle.fontSize}px sans-serif`;
      ctx.fillStyle = headerStyle.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      const lines = wrapText(ctx, headerText, dWidth * 0.9);
      
      // Draw background stripe for slogan
      const stripeHeight = lines.length * headerStyle.fontSize * 1.5;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(0, headerStyle.yPos - stripeHeight/2, dWidth, stripeHeight);
      
      ctx.fillStyle = headerStyle.color;
      lines.forEach((line, i) => {
        const yPos = headerStyle.yPos + (i - (lines.length - 1) / 2) * headerStyle.fontSize * 1.2;
        ctx.fillText(line, dWidth / 2, yPos);
      });
    }

    // Draw Subtitles
    const t = voiceoverAudioRef.current?.currentTime || 0;
    const currentSub = subtitles.find(s => t >= s.start && t <= s.end);
    
    if (currentSub) {
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      const lines = wrapText(ctx, currentSub.text, dWidth * 0.85);
      const lineHeight = 54;
      const bottomY = dHeight - 180;
      
      lines.forEach((line, i) => {
        const yPos = bottomY + (i * lineHeight) - ((lines.length - 1) * lineHeight / 2);
        ctx.strokeStyle = 'black';
        ctx.lineWidth = 8;
        ctx.strokeText(line, dWidth / 2, yPos);
        ctx.fillStyle = '#facc15'; // Tailwind yellow-400
        ctx.fillText(line, dWidth / 2, yPos);
      });
    }

    if (isPlaying || isExporting) {
      requestAnimationFrame(renderFrame);
    }
  }, [headerText, headerStyle, subtitles, isPlaying, isExporting]);

  useEffect(() => {
    renderFrame();
  }, [renderFrame, headerText, headerStyle, subtitles]);

  const handleDownload = async () => {
    initAudioMixing();
    connectAudioNodes();
    
    if (!videoRef.current || !canvasRef.current || !audioContextRef.current || !mixedDestinationRef.current || !voiceoverAudioRef.current) return;

    const video = videoRef.current;
    const voiceover = voiceoverAudioRef.current;
    const bgm = bgMusicAudioRef.current;
    const dest = mixedDestinationRef.current;

    setIsExporting(true);
    setExportProgress(0);

    // Reset all to start
    video.currentTime = 0;
    voiceover.currentTime = 0;
    if (bgm) bgm.currentTime = 0;

    const canvasStream = canvasRef.current.captureStream(30);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks()
    ]);

    const recorder = new MediaRecorder(combinedStream, { mimeType: 'video/webm;codecs=vp9,opus' });
    const chunks: Blob[] = [];

    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `兆辉防腐_宣传视频_${Date.now()}.webm`;
      a.click();
      setIsExporting(false);
      setIsPlaying(false);
    };

    recorder.start();
    video.play();
    voiceover.play();
    if (bgm) bgm.play();
    setIsPlaying(true);

    const checkStatus = setInterval(() => {
      if (voiceover.ended) {
        recorder.stop();
        video.pause();
        voiceover.pause();
        if (bgm) bgm.pause();
        clearInterval(checkStatus);
      }
      setExportProgress((voiceover.currentTime / (voiceover.duration || 1)) * 100);
    }, 100);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20">
      {isExporting && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-white rounded-3xl p-10 max-w-sm w-full shadow-2xl">
            <div className="w-20 h-20 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
            </div>
            <h2 className="text-2xl font-bold mb-2">正在导出视频</h2>
            <p className="text-slate-500 text-sm mb-6">请保持页面开启，直到导出完成...</p>
            <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
              <div 
                className="h-full bg-blue-600 transition-all duration-300" 
                style={{ width: `${Math.round(exportProgress)}%` }}
              ></div>
            </div>
            <p className="mt-2 font-bold text-blue-600">{Math.round(exportProgress)}%</p>
          </div>
        </div>
      )}

      <header className="bg-white border-b sticky top-0 z-30 shadow-sm px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-black">ZH</span>
            </div>
            <div>
              <h1 className="text-lg font-bold leading-none">江苏兆辉防腐科技</h1>
              <p className="text-xs text-slate-500 font-medium">自动化工业防腐专家 · 视频智能剪辑</p>
            </div>
          </div>
          {status === ProcessingStatus.READY && !isExporting && (
            <button 
              onClick={handleDownload}
              className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-full text-sm font-bold shadow-lg shadow-blue-200 transition-all active:scale-95"
            >
              导出高清视频
            </button>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left Side: Controls */}
        <div className="lg:col-span-5 space-y-8">
          <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-6 flex items-center">
              <span className="w-6 h-6 bg-slate-100 rounded-full flex items-center justify-center mr-2 text-[10px]">01</span>
              素材准备
            </h3>
            
            <div className="space-y-6">
              <div className="group">
                <label className="block text-sm font-bold mb-2 text-slate-700">拍摄现场视频</label>
                <div className="relative border-2 border-dashed border-slate-200 rounded-xl p-6 text-center hover:border-blue-400 transition-colors group-hover:bg-blue-50/50">
                  <input 
                    type="file" 
                    accept="video/*" 
                    onChange={(e) => setVideoFile(e.target.files?.[0] || null)} 
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-600">{videoFile ? videoFile.name : '点击或拖拽上传工程视频'}</p>
                    <p className="text-xs text-slate-400">支持 MP4, MOV 等格式</p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold mb-2 text-slate-700">背景音乐 (BGM)</label>
                <input 
                  type="file" 
                  accept="audio/*" 
                  onChange={(e) => setBgMusic(e.target.files?.[0] || null)} 
                  className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>

              <div className="p-4 bg-slate-50 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">BGM 音量: {Math.round(bgMusicVolume * 100)}%</span>
                  <input 
                    type="range" min="0" max="1" step="0.01" 
                    value={bgMusicVolume} 
                    onChange={(e) => setBgMusicVolume(parseFloat(e.target.value))}
                    className="w-32 accent-blue-600"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">视频原音</span>
                  <button 
                    onClick={() => setIsOriginalMuted(!isOriginalMuted)}
                    className={`text-[10px] font-bold px-3 py-1 rounded-full transition-colors ${isOriginalMuted ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}
                  >
                    {isOriginalMuted ? '已关闭' : '保持打开'}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-6 flex items-center">
              <span className="w-6 h-6 bg-slate-100 rounded-full flex items-center justify-center mr-2 text-[10px]">02</span>
              标语与品牌
            </h3>

            <div className="space-y-6">
              <div>
                <label className="block text-sm font-bold mb-2 text-slate-700">顶部标语内容</label>
                <input 
                  type="text" 
                  value={headerText} 
                  onChange={(e) => setHeaderText(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="例如：江苏兆辉防腐科技 - 专注高标准施工"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-2">字体大小 ({headerStyle.fontSize}px)</label>
                  <input 
                    type="range" min="20" max="100" 
                    value={headerStyle.fontSize} 
                    onChange={(e) => setHeaderStyle(s => ({...s, fontSize: parseInt(e.target.value)}))}
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-2">上下位置 (Y轴)</label>
                  <input 
                    type="range" min="50" max="600" 
                    value={headerStyle.yPos} 
                    onChange={(e) => setHeaderStyle(s => ({...s, yPos: parseInt(e.target.value)}))}
                    className="w-full accent-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center space-x-4">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-slate-500 mb-2">字体颜色</label>
                  <div className="flex items-center space-x-2">
                    <input 
                      type="color" 
                      value={headerStyle.color} 
                      onChange={(e) => setHeaderStyle(s => ({...s, color: e.target.value}))}
                      className="w-8 h-8 rounded border-none cursor-pointer bg-transparent"
                    />
                    <span className="text-xs font-mono text-slate-400 uppercase">{headerStyle.color}</span>
                  </div>
                </div>
                <div className="flex space-x-2 pt-6">
                  <button 
                    onClick={() => setHeaderStyle(s => ({...s, isBold: !s.isBold}))}
                    className={`w-8 h-8 rounded text-xs font-bold transition-colors ${headerStyle.isBold ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'}`}
                  >B</button>
                  <button 
                    onClick={() => setHeaderStyle(s => ({...s, isItalic: !s.isItalic}))}
                    className={`w-8 h-8 rounded text-xs font-italic transition-colors ${headerStyle.isItalic ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'}`}
                  >I</button>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-6 flex items-center">
              <span className="w-6 h-6 bg-slate-100 rounded-full flex items-center justify-center mr-2 text-[10px]">03</span>
              AI 配音脚本
            </h3>
            
            <div className="space-y-4">
              <textarea 
                rows={6} 
                value={script} 
                onChange={(e) => setScript(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                placeholder="在此输入宣传文案，AI将自动朗读并生成同步字幕..."
              />
              
              <button 
                onClick={handleProcess}
                disabled={status !== ProcessingStatus.IDLE && status !== ProcessingStatus.READY}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-4 rounded-xl shadow-lg shadow-blue-100 transition-all flex items-center justify-center space-x-2"
              >
                {status === ProcessingStatus.IDLE && <span>生成 AI 内容</span>}
                {status === ProcessingStatus.GENERATING_VOICE && <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div><span>正在生成配音</span></>}
                {status === ProcessingStatus.GENERATING_SUBTITLES && <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div><span>正在对齐字幕</span></>}
                {status === ProcessingStatus.READY && <span>重新生成</span>}
              </button>
            </div>
          </section>
        </div>

        {/* Right Side: Preview */}
        <div className="lg:col-span-7">
          <div className="sticky top-24">
            <div className="relative max-w-[400px] mx-auto bg-slate-900 rounded-[3rem] p-4 shadow-2xl">
              <div className="absolute top-1/2 -left-1 w-1 h-12 bg-slate-700 rounded-l-md"></div>
              <div className="aspect-[9/16] bg-black rounded-[2.2rem] overflow-hidden relative group">
                {videoUrl ? (
                  <>
                    <canvas ref={canvasRef} className="w-full h-full object-contain" />
                    <video 
                      ref={videoRef} 
                      src={videoUrl} 
                      className="hidden" 
                      crossOrigin="anonymous" 
                      loop
                      muted={isOriginalMuted}
                      onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)} 
                    />
                    <audio ref={voiceoverAudioRef} src={voiceoverUrl || ''} className="hidden" crossOrigin="anonymous" onEnded={() => setIsPlaying(false)} />
                    <audio ref={bgMusicAudioRef} src={bgMusicUrl || ''} loop className="hidden" crossOrigin="anonymous" />
                    
                    {!isPlaying && (
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center cursor-pointer transition-opacity" onClick={togglePlay}>
                        <div className="w-20 h-20 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center border border-white/30 hover:scale-110 transition-transform">
                          <svg className="w-10 h-10 fill-white" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                        </div>
                      </div>
                    )}

                    {/* Progress Bar Overlay */}
                    <div className="absolute bottom-6 left-6 right-6 p-4 bg-black/60 backdrop-blur-md rounded-2xl border border-white/10 flex items-center space-x-4 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={togglePlay} className="text-white hover:text-blue-400">
                        {isPlaying ? (
                          <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
                        ) : (
                          <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                        )}
                      </button>
                      <div className="flex-1 h-1.5 bg-white/20 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-blue-500 transition-all duration-100" 
                          style={{ width: `${(currentTime / (voiceoverAudioRef.current?.duration || 1)) * 100}%` }}
                        ></div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-600 space-y-4">
                    <svg className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <p className="text-[10px] font-bold uppercase tracking-[0.3em]">等待上传视频</p>
                  </div>
                )}
              </div>
            </div>
            <p className="text-center mt-6 text-xs text-slate-400 font-medium">9:16 竖版高清预览</p>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;