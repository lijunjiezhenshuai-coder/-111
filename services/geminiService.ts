
import { GoogleGenAI, Modality } from "@google/genai";
import { decode, decodeAudioData, audioBufferToWavUrl } from "../utils/audioUtils";
import { Subtitle } from "../types";

export const generateVoiceover = async (text: string): Promise<{ audioUrl: string, duration: number }> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text: `请用稳重、专业的商务男声朗读以下关于江苏兆辉防腐科技的宣传文案。语速适中，情感饱满：\n\n${text}` }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' }, 
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("Voiceover generation failed.");

  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  const audioBytes = decode(base64Audio);
  const audioBuffer = await decodeAudioData(audioBytes, audioContext, 24000, 1);
  
  const audioUrl = audioBufferToWavUrl(audioBuffer);
  return { audioUrl, duration: audioBuffer.duration };
};

/**
 * Splits the script into subtitles and calculates their timing based on character length.
 * This provides much better synchronization with the audio than an even split.
 */
export const splitScriptIntoSubtitles = async (script: string, totalDuration: number): Promise<Subtitle[]> => {
  // Split by punctuation but keep the punctuation or at least sensible chunks
  const segments = script.split(/([,，。！？.!?\n])/).filter(s => s.trim().length > 0);
  
  // Re-combine punctuation with the preceding text
  const finalizedSegments: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i].trim();
    if (s.match(/[,，。！？.!?\n]/) && finalizedSegments.length > 0) {
      finalizedSegments[finalizedSegments.length - 1] += s;
    } else {
      finalizedSegments.push(s);
    }
  }

  const totalChars = finalizedSegments.reduce((sum, s) => sum + s.length, 0);
  let currentStart = 0;

  return finalizedSegments.map((text) => {
    const charRatio = text.length / totalChars;
    const duration = charRatio * totalDuration;
    const subtitle = {
      text,
      start: currentStart,
      end: currentStart + duration
    };
    currentStart += duration;
    return subtitle;
  });
};
