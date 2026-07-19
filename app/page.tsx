"use client";

import { useState, useRef, useEffect } from "react";
import styles from "./page.module.css";

const WS_URI = "wss://tamnguyenvan-production--streaming-tts-streamingtts-asgi-app.modal.run/ws";

export default function Home() {
  const [text, setText] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [ttft, setTtft] = useState<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    // Cleanup on unmount
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (audioCtxRef.current) audioCtxRef.current.close();
    };
  }, []);

  const handleSubmit = async () => {
    if (!text.trim()) return;

    // Clean up previous connection if exists
    if (wsRef.current) {
      wsRef.current.close();
    }

    // Reset state
    setIsGenerating(true);
    setStatus("Connecting...");
    setTtft(null);
    
    // Initialize or resume audio context (must be after user gesture)
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new AudioContextClass({ sampleRate: 24000 });
    } else if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    
    // Reset play time to current time
    nextPlayTimeRef.current = audioCtxRef.current.currentTime + 0.1;

    const ws = new WebSocket(WS_URI);
    wsRef.current = ws;

    ws.binaryType = "arraybuffer";

    const startTime = performance.now();
    let receivedFirstToken = false;

    ws.onopen = () => {
      setStatus("Synthesizing...");
      // Send text
      ws.send(text);
      // Send [DONE] immediately as required by backend
      ws.send("[DONE]");
    };

    ws.onmessage = (event) => {
      if (!receivedFirstToken) {
        receivedFirstToken = true;
        setTtft(performance.now() - startTime);
        setStatus("Playing Audio...");
      }

      const arrayBuffer = event.data;
      if (!(arrayBuffer instanceof ArrayBuffer)) return;

      const int16Array = new Int16Array(arrayBuffer);
      const float32Array = new Float32Array(int16Array.length);

      // Convert 16-bit PCM to Float32 [-1.0, 1.0]
      for (let i = 0; i < int16Array.length; i++) {
        float32Array[i] = int16Array[i] / 32768.0;
      }

      if (audioCtxRef.current) {
        const audioBuffer = audioCtxRef.current.createBuffer(1, float32Array.length, 24000);
        audioBuffer.getChannelData(0).set(float32Array);

        const source = audioCtxRef.current.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioCtxRef.current.destination);

        const currentTime = audioCtxRef.current.currentTime;
        if (nextPlayTimeRef.current < currentTime) {
          nextPlayTimeRef.current = currentTime + 0.05; // slight buffer
        }

        source.start(nextPlayTimeRef.current);
        nextPlayTimeRef.current += audioBuffer.duration;
      }
    };

    ws.onclose = () => {
      setStatus("Finished");
      setIsGenerating(false);
    };

    ws.onerror = (err) => {
      console.error("WebSocket error:", err);
      setStatus("Error occurred");
      setIsGenerating(false);
    };
  };

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>Streaming TTS</h1>
        <p className={styles.subtitle}>Ultra-low latency text-to-speech built with Moshi.</p>
      </header>

      <main className={styles.card}>
        <textarea
          className={styles.textarea}
          placeholder="Enter text to synthesize in real-time..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={isGenerating}
        />

        <div className={styles.controls}>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Time to First Token</span>
            <span className={`${styles.metricValue} ${ttft !== null ? styles.highlight : ''}`}>
              {ttft !== null ? `${ttft.toFixed(0)} ms` : '-- ms'}
            </span>
          </div>

          <button 
            className={styles.button} 
            onClick={handleSubmit} 
            disabled={isGenerating || !text.trim()}
          >
            {isGenerating ? (
              <>
                <div className={styles.spinner}></div>
                Synthesizing
              </>
            ) : (
              "Generate Audio"
            )}
          </button>
        </div>

        <div className={styles.status}>
          {status}
        </div>
        
        {isGenerating && status === "Playing Audio..." && (
          <div className={styles.visualizer}>
            <div className={styles.bar}></div>
            <div className={styles.bar}></div>
            <div className={styles.bar}></div>
            <div className={styles.bar}></div>
            <div className={styles.bar}></div>
          </div>
        )}
      </main>
    </div>
  );
}
