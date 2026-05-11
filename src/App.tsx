import { useEffect, useRef, useState } from 'react';

type Direction = 'en_to_it' | 'it_to_en';

type Message = {
  type: string;
  error?: string;
  originalText?: string;
  translatedText?: string;
  audioBase64?: string;
};

export function App() {
  const [running, setRunning] = useState(false);
  const [direction, setDirection] = useState<Direction>('en_to_it');
  const [status, setStatus] = useState('Ready');
  const [originalText, setOriginalText] = useState('');
  const [translatedText, setTranslatedText] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      stopTranslation();
    };
  }, []);

  const startTranslation = async () => {
    try {
      setStatus('Requesting microphone permission...');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const ws = new WebSocket(`ws://${window.location.hostname}:8080/translate`);
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus('Connected. Listening...');
        ws.send(JSON.stringify({ type: 'start', direction }));

        const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
        recorderRef.current = recorder;

        recorder.ondataavailable = async (event) => {
          if (!event.data.size || ws.readyState !== WebSocket.OPEN) return;
          const arr = await event.data.arrayBuffer();
          const bytes = new Uint8Array(arr);
          let binary = '';
          bytes.forEach((b) => (binary += String.fromCharCode(b)));
          ws.send(JSON.stringify({ type: 'audio_chunk', audioBase64: btoa(binary) }));
        };

        recorder.start(250);
        setRunning(true);
      };

      ws.onmessage = async (event) => {
        const message: Message = JSON.parse(event.data);

        if (message.type === 'transcript_update') {
          if (message.originalText !== undefined) setOriginalText(message.originalText);
          if (message.translatedText !== undefined) setTranslatedText(message.translatedText);
        }

        if (message.type === 'translated_audio' && message.audioBase64) {
          await playPcm16Audio(message.audioBase64, 24000);
        }

        if (message.type === 'error') {
          setStatus(message.error ?? 'Unexpected error');
        }
      };

      ws.onclose = () => {
        setStatus('Disconnected');
        stopTranslation(false);
      };

      ws.onerror = () => {
        setStatus('Connection error');
      };
    } catch {
      setStatus('Microphone permission denied or unavailable');
      stopTranslation();
    }
  };

  const stopTranslation = (closeSocket = true) => {
    recorderRef.current?.stop();
    recorderRef.current = null;

    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;

    if (closeSocket && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }));
      wsRef.current.close();
    }
    wsRef.current = null;
    setRunning(false);
    setStatus((prev) => (prev === 'Disconnected' ? prev : 'Stopped'));
  };

  const toggle = () => (running ? stopTranslation() : startTranslation());

  const playPcm16Audio = async (audioBase64: string, sampleRate: number) => {
    const audioContext = audioContextRef.current ?? new AudioContext();
    audioContextRef.current = audioContext;

    const binary = atob(audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    const pcm = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) {
      float32[i] = pcm[i] / 32768;
    }

    const buffer = audioContext.createBuffer(1, float32.length, sampleRate);
    buffer.copyToChannel(float32, 0);
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContext.destination);
    source.start();
  };

  return (
    <main className="container">
      <h1>Live EN ↔ IT Translator</h1>
      <p className="status">{status}</p>

      <label>
        Direction
        <select value={direction} onChange={(e) => setDirection(e.target.value as Direction)} disabled={running}>
          <option value="en_to_it">English → Italian</option>
          <option value="it_to_en">Italian → English</option>
        </select>
      </label>

      <button className={running ? 'stop' : 'start'} onClick={toggle}>
        {running ? 'Stop' : 'Start'}
      </button>

      <section>
        <h2>Original</h2>
        <p>{originalText || '...'}</p>
      </section>

      <section>
        <h2>Translated</h2>
        <p>{translatedText || '...'}</p>
      </section>
    </main>
  );
}
