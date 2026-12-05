import { useEffect } from 'react';

/**
 * Audio LEVEL only (Web Audio API). No recording, no transcription, no speaker identification.
 * Raises one low-severity signal after sustained noise well above the student's own calibrated baseline.
 */
export default function VoiceMonitor({ stream, onEvent, onStatus }) {
  useEffect(() => {
    const track = stream?.getAudioTracks?.()[0];
    if (!track) { onStatus?.('off'); return undefined; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const started = Date.now();
    let baseSum = 0, baseN = 0, loudSince = null, raised = false;
    onStatus?.('active');

    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let s = 0;
      for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / buf.length);
      if (Date.now() - started < 4000) { baseSum += rms; baseN++; return; } // calibrate on ambient noise
      const threshold = Math.max(0.06, (baseSum / Math.max(1, baseN)) * 3);
      if (rms > threshold) {
        if (!loudSince) loudSince = Date.now();
        if (!raised && Date.now() - loudSince >= 3000) {
          raised = true;
          onEvent('audio_activity', { confidence: Math.min(1, rms / (threshold * 2)), durationMs: Date.now() - loudSince, meta: { level: Math.round(rms * 1000) / 1000 } });
        }
      } else { loudSince = null; raised = false; }
    }, 250);
    const ended = () => onStatus?.('lost');
    track.addEventListener('ended', ended);
    return () => { clearInterval(timer); track.removeEventListener('ended', ended); ctx.close().catch(() => {}); };
  }, [stream]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
