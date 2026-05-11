import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import WebSocket from 'ws';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const PORT = Number(process.env.PORT ?? 8080);

const app = express();
app.use(cors());
app.get('/health', (_, res) => res.json({ ok: true }));

const server = createServer(app);
const wss = new WebSocket.Server({ server, path: '/translate' });

wss.on('connection', (client) => {
  let openAiWs: WebSocket | null = null;

  client.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());

      if (msg.type === 'start') {
        if (!OPENAI_API_KEY) {
          client.send(JSON.stringify({ type: 'error', error: 'OPENAI_API_KEY missing on server' }));
          return;
        }

        openAiWs = new WebSocket('wss://api.openai.com/v1/realtime?model=gpt-realtime-translate', {
          headers: {
            Authorization: `Bearer ${OPENAI_API_KEY}`,
            'OpenAI-Beta': 'realtime=v1',
          },
        });

        openAiWs.on('open', () => {
          const direction = msg.direction === 'it_to_en' ? 'Italian to English' : 'English to Italian';
          openAiWs?.send(
            JSON.stringify({
              type: 'session.update',
              session: {
                modalities: ['audio', 'text'],
                instructions: `You are a live interpreter. Translate ${direction}. Return translated speech and text.`,
                input_audio_format: 'pcm16',
                output_audio_format: 'pcm16',
              },
            }),
          );
        });

        openAiWs.on('message', (evt) => {
          const data = JSON.parse(evt.toString());

          if (data.type === 'response.audio.delta' && data.delta) {
            client.send(JSON.stringify({ type: 'translated_audio', audioBase64: data.delta }));
          }

          if (data.type === 'response.audio_transcript.delta' && data.delta) {
            client.send(JSON.stringify({ type: 'transcript_update', translatedText: data.delta }));
          }

          if (data.type === 'conversation.item.input_audio_transcription.delta' && data.delta) {
            client.send(JSON.stringify({ type: 'transcript_update', originalText: data.delta }));
          }

          if (data.type === 'error') {
            client.send(JSON.stringify({ type: 'error', error: data.error?.message ?? 'OpenAI realtime error' }));
          }
        });

        openAiWs.on('close', () => {
          client.send(JSON.stringify({ type: 'error', error: 'OpenAI connection closed' }));
        });

        openAiWs.on('error', () => {
          client.send(JSON.stringify({ type: 'error', error: 'OpenAI connection failed' }));
        });
      }

      if (msg.type === 'audio_chunk' && openAiWs?.readyState === WebSocket.OPEN) {
        openAiWs.send(JSON.stringify({ type: 'input_audio_buffer.append', audio: msg.audioBase64 }));
        openAiWs.send(JSON.stringify({ type: 'input_audio_buffer.commit' }));
        openAiWs.send(JSON.stringify({ type: 'response.create' }));
      }

      if (msg.type === 'stop') {
        openAiWs?.close();
        openAiWs = null;
      }
    } catch {
      client.send(JSON.stringify({ type: 'error', error: 'Invalid message format' }));
    }
  });

  client.on('close', () => {
    openAiWs?.close();
    openAiWs = null;
  });
});

server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
