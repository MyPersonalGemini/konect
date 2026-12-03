import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface VideoFrameInput {
  b64: string;
  durationSec?: number;
}

interface ConcatEntry {
  filePath: string;
  durationSec: number;
}

interface VideoJob {
  id: string;
  dir: string;
  fps: number;
  title: string;
  createdAt: number;
  audioPath?: string;
  hasCustomDurations: boolean;
  entries: Map<number, ConcatEntry>;
}

const activeJobs = new Map<string, VideoJob>();

async function cleanupJob(jobId: string) {
  const job = activeJobs.get(jobId);
  if (!job) return;
  activeJobs.delete(jobId);
  try {
    await fs.rm(job.dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}

export async function createVideoRenderJob(fps = 30, title = 'konekt-video') {
  // Prune abandoned jobs older than 30 minutes
  const now = Date.now();
  for (const [id, job] of activeJobs.entries()) {
    if (now - job.createdAt > 30 * 60 * 1000) {
      void cleanupJob(id);
    }
  }

  const jobId = crypto.randomBytes(12).toString('hex');
  const dir = path.join(os.tmpdir(), `konekt_mp4_${jobId}`);
  await fs.mkdir(dir, { recursive: true });

  activeJobs.set(jobId, {
    id: jobId,
    dir,
    fps: Math.min(Math.max(Number(fps) || 30, 15), 60),
    title,
    createdAt: now,
    hasCustomDurations: false,
    entries: new Map(),
  });

  return jobId;
}

export async function attachJobAudio(
  jobId: string,
  audioBuffer: Buffer,
  mimeType = 'audio/webm'
) {
  const job = activeJobs.get(jobId);
  if (!job) {
    throw new Error('Video render job not found or expired.');
  }
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  const ext = cleanMime.includes('mp4') || cleanMime.includes('m4a')
    ? 'm4a'
    : cleanMime.includes('mpeg') || cleanMime.includes('mp3')
    ? 'mp3'
    : cleanMime.includes('wav')
    ? 'wav'
    : cleanMime.includes('ogg')
    ? 'ogg'
    : 'webm';

  const audioPath = path.join(job.dir, `voice.${ext}`);
  await fs.writeFile(audioPath, audioBuffer);
  job.audioPath = audioPath;
}

export async function appendVideoFrames(
  jobId: string,
  startIndex: number,
  frames: Array<string | VideoFrameInput>
) {
  const job = activeJobs.get(jobId);
  if (!job) {
    throw new Error('Video render job not found or expired.');
  }

  const defaultDur = 1 / job.fps;

  await Promise.all(
    frames.map(async (item, offset) => {
      const idx = startIndex + offset;
      const b64 = typeof item === 'string' ? item : item.b64;
      const dur =
        typeof item === 'object' && item.durationSec && item.durationSec > 0
          ? item.durationSec
          : defaultDur;

      if (typeof item === 'object' && item.durationSec && item.durationSec > 0) {
        job.hasCustomDurations = true;
      }

      const frameNum = String(idx).padStart(6, '0');
      const filePath = path.join(job.dir, `frame_${frameNum}.jpg`);
      await fs.writeFile(filePath, Buffer.from(b64, 'base64'));
      job.entries.set(idx, { filePath, durationSec: dur });
    })
  );
}

export async function encodeJobToMp4(jobId: string): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const job = activeJobs.get(jobId);
  if (!job) {
    throw new Error('Video render job not found or expired.');
  }

  const outputPath = path.join(job.dir, 'output.mp4');

  try {
    const ffmpegArgs: string[] = ['-y'];

    if (job.hasCustomDurations && job.entries.size > 0) {
      const sortedKeys = Array.from(job.entries.keys()).sort((a, b) => a - b);
      const lines: string[] = [];
      let lastPath = '';
      for (const k of sortedKeys) {
        const entry = job.entries.get(k)!;
        const safePath = entry.filePath.replace(/'/g, "'\\''");
        lines.push(`file '${safePath}'`);
        lines.push(`duration ${entry.durationSec.toFixed(6)}`);
        lastPath = safePath;
      }
      if (lastPath) {
        lines.push(`file '${lastPath}'`);
      }

      const concatPath = path.join(job.dir, 'concat.txt');
      await fs.writeFile(concatPath, lines.join('\n'), 'utf8');

      ffmpegArgs.push('-f', 'concat', '-safe', '0', '-i', concatPath);
    } else {
      const inputPattern = path.join(job.dir, 'frame_%06d.jpg');
      ffmpegArgs.push('-framerate', String(job.fps), '-i', inputPattern);
    }

    if (job.audioPath) {
      ffmpegArgs.push('-i', job.audioPath);
    }

    ffmpegArgs.push(
      '-vf',
      `fps=${job.fps},format=yuv420p`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '22'
    );

    if (job.audioPath) {
      ffmpegArgs.push('-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '128k', '-shortest');
    }

    ffmpegArgs.push('-movflags', '+faststart', outputPath);

    await execFileAsync('ffmpeg', ffmpegArgs, {
      timeout: 5 * 60 * 1000,
      maxBuffer: 10 * 1024 * 1024,
    });

    const buffer = await fs.readFile(outputPath);
    const safeTitle =
      job.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'konekt-motion-video';

    return {
      buffer,
      filename: `${safeTitle}.mp4`,
    };
  } finally {
    await cleanupJob(jobId);
  }
}
