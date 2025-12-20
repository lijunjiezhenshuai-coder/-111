
export interface Subtitle {
  text: string;
  start: number;
  end: number;
}

export interface HeaderStyle {
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  color: string;
  yPos: number; // Vertical position from top
}

export interface VideoState {
  videoUrl: string | null;
  script: string;
  headerText: string;
  bgMusicUrl: string | null;
  voiceoverAudioUrl: string | null;
  subtitles: Subtitle[];
  isProcessing: boolean;
}

export enum ProcessingStatus {
  IDLE = 'IDLE',
  GENERATING_VOICE = 'GENERATING_VOICE',
  GENERATING_SUBTITLES = 'GENERATING_SUBTITLES',
  READY = 'READY'
}
