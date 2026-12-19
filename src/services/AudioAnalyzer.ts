import type { BirdType, VoiceAcousticData } from '../types/ekasa';

export class AudioAnalyzer {
  public static async analyzeAudioBlob(blob: Blob): Promise<VoiceAcousticData> {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();

    try {
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      const sampleRate = audioBuffer.sampleRate;
      const samples = audioBuffer.getChannelData(0);
      const durationSeconds = Number(audioBuffer.duration.toFixed(2));

      const frameSize = Math.floor(sampleRate * 0.04); // 40ms frames
      const hopSize = Math.floor(sampleRate * 0.02); // 20ms hop
      const pitches: number[] = [];
      const frameRms: number[] = [];
      const centroids: number[] = [];

      for (let start = 0; start + frameSize < samples.length; start += hopSize) {
        let sumSq = 0;
        let zeroCrossings = 0;
        for (let i = 0; i < frameSize; i++) {
          const val = samples[start + i];
          sumSq += val * val;
          if (i > 0 && ((samples[start + i - 1] >= 0 && val < 0) || (samples[start + i - 1] < 0 && val >= 0))) {
            zeroCrossings += 1;
          }
        }
        const rms = Math.sqrt(sumSq / frameSize);
        frameRms.push(rms);

        if (rms > 0.015) {
          // Autocorrelation / YIN-style pitch estimate between 75 Hz and 420 Hz
          const minLag = Math.floor(sampleRate / 420);
          const maxLag = Math.floor(sampleRate / 75);
          let bestLag = -1;
          let bestCorr = 0;

          for (let lag = minLag; lag <= maxLag; lag++) {
            let num = 0;
            let denA = 0;
            let denB = 0;
            for (let i = 0; i < frameSize - maxLag; i++) {
              const a = samples[start + i];
              const b = samples[start + i + lag];
              num += a * b;
              denA += a * a;
              denB += b * b;
            }
            const corr = denA > 0 && denB > 0 ? num / Math.sqrt(denA * denB) : 0;
            if (corr > bestCorr) {
              bestCorr = corr;
              bestLag = lag;
            }
          }

          if (bestLag > 0 && bestCorr > 0.45) {
            pitches.push(sampleRate / bestLag);
          }

          const estimatedCentroid = Math.min(
            4200,
            Math.max(400, (zeroCrossings * sampleRate) / (2 * frameSize))
          );
          centroids.push(estimatedCentroid);
        }
      }

      const avgRms =
        frameRms.length > 0
          ? frameRms.reduce((a, b) => a + b, 0) / frameRms.length
          : 0.04;

      const silentFrames = frameRms.filter((r) => r < Math.max(0.01, avgRms * 0.35)).length;
      const pauseRatio = frameRms.length > 0 ? Number((silentFrames / frameRms.length).toFixed(3)) : 0.25;

      // Onset rate from local RMS rises
      let onsets = 0;
      for (let i = 1; i < frameRms.length; i++) {
        if (frameRms[i] > avgRms * 1.15 && frameRms[i - 1] <= avgRms * 1.15) {
          onsets += 1;
        }
      }
      const onsetRatePerSec =
        durationSeconds > 0 ? Number((onsets / durationSeconds).toFixed(2)) : 3.2;

      const validPitches = pitches.length > 0 ? pitches : [168];
      const pitchHzMean = Number(
        (validPitches.reduce((a, b) => a + b, 0) / validPitches.length).toFixed(1)
      );
      const variance =
        validPitches.reduce((acc, p) => acc + (p - pitchHzMean) ** 2, 0) /
        validPitches.length;
      const pitchHzStd = Number(Math.sqrt(variance).toFixed(1));
      const pitchHzMin = Number(Math.min(...validPitches).toFixed(1));
      const pitchHzMax = Number(Math.max(...validPitches).toFixed(1));

      const spectralCentroidHz =
        centroids.length > 0
          ? Number((centroids.reduce((a, b) => a + b, 0) / centroids.length).toFixed(0))
          : 1450;

      let primaryTemperamentSignal: BirdType = 'Dove';
      if (pitchHzStd > 30 && spectralCentroidHz > 1650) {
        primaryTemperamentSignal = 'Peacock';
      } else if (onsetRatePerSec >= 3.8 && pauseRatio < 0.24) {
        primaryTemperamentSignal = 'Eagle';
      } else if (pitchHzStd < 16 && pauseRatio > 0.3) {
        primaryTemperamentSignal = 'Owl';
      }

      const vocalProfileLabel =
        pitchHzStd <= 22 && pauseRatio >= 0.2
          ? 'Warm, Measured & Composed Cadence'
          : pitchHzStd > 30
            ? 'Expressive, Resonant & Persuasive Delivery'
            : 'Crisp, Decisive & Action-Paced Articulation';

      return {
        durationSeconds: Math.max(0.5, durationSeconds),
        pitchHzMean,
        pitchHzStd,
        pitchHzMin,
        pitchHzMax,
        energyRms: Number(avgRms.toFixed(4)),
        pauseRatio,
        onsetRatePerSec,
        spectralCentroidHz,
        vocalProfileLabel,
        primaryTemperamentSignal,
      };
    } finally {
      await ctx.close();
    }
  }
}
