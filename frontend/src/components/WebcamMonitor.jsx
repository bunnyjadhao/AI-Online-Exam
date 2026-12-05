import { useEffect, useRef, useState } from 'react';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
// A state must persist this long before an event is raised (avoids alert spam from blinks / brief glances)
const HOLD_MS = { no_face: 3000, multiple_faces: 2000, looking_away: 4000 };

/**
 * Runs MediaPipe Face Landmarker in the browser. Nothing is recorded or uploaded:
 * only small event signals are sent through onEvent. Head direction is an APPROXIMATE estimate.
 */
export default function WebcamMonitor({ stream, onEvent, onStatus }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    const v = videoRef.current;
    if (v && stream) { v.srcObject = stream; v.play().catch(() => {}); }
  }, [stream]);

  useEffect(() => {
    if (!stream) return undefined;
    let landmarker, timer, cancelled = false;
    const track = stream.getVideoTracks()[0];
    const lost = () => { setStatus('lost'); onStatus?.('lost'); onEvent('camera_lost', { confidence: 1 }); };
    track?.addEventListener('ended', lost);

    let state = 'ok', since = Date.now(), raised = false;
    const setState = (s) => { if (s !== state) { state = s; since = Date.now(); raised = false; } };

    (async () => {
      try {
        const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
        const files = await FilesetResolver.forVisionTasks(WASM);
        landmarker = await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numFaces: 2,
        });
        if (cancelled) return;
        setStatus('active'); onStatus?.('active');
        timer = setInterval(() => {
          const v = videoRef.current;
          if (!v || v.readyState < 2 || track?.readyState === 'ended') return;
          const res = landmarker.detectForVideo(v, performance.now());
          const faces = res.faceLandmarks || [];
          let conf = 1;
          if (faces.length === 0) setState('no_face');
          else if (faces.length > 1) setState('multiple_faces');
          else {
            const lm = faces[0];
            const width = lm[454].x - lm[234].x || 1;
            const ratio = (lm[1].x - lm[234].x) / width; // ~0.5 when facing the screen
            if (ratio < 0.3 || ratio > 0.7) { setState('looking_away'); conf = Math.min(1, Math.abs(ratio - 0.5) / 0.3); }
            else setState('ok');
          }
          if (state !== 'ok' && !raised && Date.now() - since >= HOLD_MS[state]) {
            raised = true;
            onEvent(state, { confidence: Math.round(conf * 100) / 100, durationMs: Date.now() - since });
          }
        }, 500);
      } catch (e) {
        // Never flag the student because OUR model failed to load
        setStatus('unavailable'); onStatus?.('unavailable');
        onEvent('technical_issue', { meta: { note: 'Face model failed to load' } });
      }
    })();

    return () => { cancelled = true; clearInterval(timer); track?.removeEventListener('ended', lost); landmarker?.close?.(); };
  }, [stream]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="cam-box">
      <video ref={videoRef} muted playsInline className="cam-video" />
      <span className={`dot ${status}`}>Camera: {status}</span>
    </div>
  );
}
