import type { GenerateContentResponse, GoogleGenAI } from '@google/genai';

const VALID_TTS_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;
export type TtsVoiceName = (typeof VALID_TTS_VOICES)[number];

export interface GeneratedTtsResult {
  id: string;
  title: string;
  script: string;
  voiceName: TtsVoiceName;
  secondVoiceName?: TtsVoiceName;
  mode: 'single' | 'dialogue';
  style?: string;
  mimeType: 'audio/wav';
  durationSec: number;
  audioBase64: string;
  wavBuffer: Buffer;
  model: string;
}

function normalizeTtsVoice(value: unknown, fallback: TtsVoiceName = 'Kore'): TtsVoiceName {
  const str = typeof value === 'string' ? value.trim() : '';
  return (VALID_TTS_VOICES as readonly string[]).includes(str) ? (str as TtsVoiceName) : fallback;
}

function isTransientTtsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number; message?: string };
  if (
    record.status === 429 ||
    record.code === 429 ||
    record.status === 503 ||
    record.code === 503 ||
    record.status === 500 ||
    record.status === 502 ||
    record.status === 504 ||
    record.status === 404
  ) {
    return true;
  }
  const msg = String(record.message || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('quota') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed')
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function buildPcmWavHeader(
  pcmByteLength: number,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const header = Buffer.alloc(44);
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmByteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmByteLength, 40);
  return header;
}

function parseDialogueTurns(script: string): {
  s1Name: string;
  s2Name: string;
  turns: Array<{ speaker: string; text: string }>;
} | null {
  const lines = script
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const speakers: string[] = [];
  const rawTurns: Array<{ speaker: string; text: string }> = [];

  for (const line of lines) {
    const match = line.match(/^([^\n:]{1,28}):\s+(.+)$/);
    if (match) {
      const label = match[1].trim();
      const text = match[2].trim();
      if (!speakers.includes(label)) {
        speakers.push(label);
      }
      const mappedSpeaker = speakers.length <= 2 ? label : speakers[1];
      rawTurns.push({ speaker: mappedSpeaker, text });
    } else if (rawTurns.length > 0) {
      rawTurns[rawTurns.length - 1].text += ` ${line}`;
    } else {
      speakers.push('Speaker1');
      rawTurns.push({ speaker: 'Speaker1', text: line });
    }
  }

  if (speakers.length >= 2 && rawTurns.length >= 2) {
    return {
      s1Name: speakers[0],
      s2Name: speakers[1],
      turns: rawTurns,
    };
  }
  return null;
}

export async function generateSpeechWav(
  aiTts: GoogleGenAI,
  params: {
    script: string;
    title?: string;
    mode?: 'single' | 'dialogue';
    voiceName?: string;
    secondVoiceName?: string;
    style?: string;
  }
): Promise<GeneratedTtsResult> {
  const cleanScript = String(params.script || '').trim().slice(0, 6000);
  if (!cleanScript) {
    throw new Error('Script text is required to generate voice audio.');
  }

  const title =
    String(params.title || 'Generated Voiceover').trim().slice(0, 80) || 'Generated Voiceover';
  const requestedMode: 'single' | 'dialogue' = params.mode === 'dialogue' ? 'dialogue' : 'single';
  const voice1 = normalizeTtsVoice(params.voiceName, 'Kore');
  const defaultSecond: TtsVoiceName = voice1 === 'Puck' ? 'Charon' : 'Puck';
  const voice2 = normalizeTtsVoice(params.secondVoiceName, defaultSecond);
  const styleHint = typeof params.style === 'string' ? params.style.trim().slice(0, 300) : '';

  const dialogue = requestedMode === 'dialogue' ? parseDialogueTurns(cleanScript) : null;

  let response: GenerateContentResponse;
  let usedModel = 'gemini-3.8-flash-lite-tts';
  let effectiveMode: 'single' | 'dialogue' = 'single';

  if (dialogue) {
    effectiveMode = 'dialogue';
    usedModel = 'gemini-3.8-flash-tts';
    const dialogueParts = dialogue.turns.map((turn) => ({
      text: turn.text,
      speechMetadata: {
        speaker: turn.speaker,
        ...(styleHint ? { style: styleHint } : {}),
      },
    }));

    try {
      response = await withTimeout(
        aiTts.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [{ role: 'user', parts: dialogueParts }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: dialogue.s1Name,
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: voice1 } },
                  },
                  {
                    speaker: dialogue.s2Name,
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: voice2 } },
                  },
                ],
              },
            },
          },
        }),
        45000,
        'Gemini TTS dialogue (gemini-3.8-flash-tts)'
      );
    } catch (err) {
      if (!isTransientTtsError(err)) throw err;
      await sleep(400);
      usedModel = 'gemini-3.8-flash-lite-tts';
      effectiveMode = 'single';
      response = await withTimeout(
        aiTts.models.generateContent({
          model: usedModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanScript,
                  ...(styleHint ? { speechMetadata: { style: styleHint } } : {}),
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voice1 },
              },
            },
          },
        }),
        45000,
        'Gemini TTS fallback (gemini-3.8-flash-lite-tts)'
      );
    }
  } else {
    try {
      usedModel = 'gemini-3.8-flash-lite-tts';
      response = await withTimeout(
        aiTts.models.generateContent({
          model: usedModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanScript,
                  ...(styleHint ? { speechMetadata: { style: styleHint } } : {}),
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voice1 },
              },
            },
          },
        }),
        45000,
        'Gemini TTS (gemini-3.8-flash-lite-tts)'
      );
    } catch (err) {
      if (!isTransientTtsError(err)) throw err;
      await sleep(400);
      usedModel = 'gemini-3.8-flash-tts';
      response = await withTimeout(
        aiTts.models.generateContent({
          model: usedModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanScript,
                  ...(styleHint ? { speechMetadata: { style: styleHint } } : {}),
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voice1 },
              },
            },
          },
        }),
        45000,
        'Gemini TTS fallback (gemini-3.8-flash-tts)'
      );
    }
  }

  const audioPart = response.candidates?.[0]?.content?.parts?.find(
    (p) => p.inlineData?.data && (p.inlineData.mimeType || '').startsWith('audio/')
  );
  const inlineData = audioPart?.inlineData;
  if (!inlineData?.data) {
    throw new Error('Gemini TTS did not return any audio data. Try simplifying the script.');
  }

  const rawBuf = Buffer.from(inlineData.data, 'base64');
  const hasRiffHeader =
    rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF';

  const wavBuf = hasRiffHeader
    ? rawBuf
    : Buffer.concat([buildPcmWavHeader(rawBuf.length, 24000, 1, 16), rawBuf]);

  const pcmBytes = Math.max(0, wavBuf.length - 44);
  const durationSec = Math.max(0.5, Math.round((pcmBytes / 48000) * 10) / 10);

  return {
    id: `tts_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    script: cleanScript,
    voiceName: voice1,
    secondVoiceName: effectiveMode === 'dialogue' ? voice2 : undefined,
    mode: effectiveMode,
    style: styleHint || undefined,
    mimeType: 'audio/wav',
    durationSec,
    audioBase64: wavBuf.toString('base64'),
    wavBuffer: wavBuf,
    model: usedModel,
  };
}
