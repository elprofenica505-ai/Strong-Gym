"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { isValidFaceDescriptor } from "@/lib/face-attendance/config";

let modelLoad: Promise<void> | null = null;
async function loadFaceModels() {
  if (!modelLoad) {
    modelLoad = (async () => {
      const faceapi = await import("@vladmandic/face-api");
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri("/models"),
        faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
      ]);
    })().catch((error) => {
      modelLoad = null;
      throw error;
    });
  }
  await modelLoad;
}

export function FaceCameraCapture({
  disabled = false,
  captureLabel,
  onCapture,
}: {
  disabled?: boolean;
  captureLabel: string;
  onCapture: (descriptor: number[]) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const stop = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setRunning(false);
  };

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function start() {
    setMessage("");
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      setMessage("La cámara requiere HTTPS y permiso del navegador. Usá el registro manual si no está disponible.");
      return;
    }
    setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "user" }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (!videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setRunning(true);
    } catch {
      stop();
      setMessage("No pudimos abrir la cámara. Revisá el permiso o usá el registro manual.");
    } finally {
      setBusy(false);
    }
  }

  async function capture() {
    const video = videoRef.current;
    if (!video || !running || busy) return;
    setBusy(true);
    setMessage("Procesando el rostro en este dispositivo…");
    try {
      await loadFaceModels();
      const faceapi = await import("@vladmandic/face-api");
      const detections = await faceapi
        .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.6 }))
        .withFaceLandmarks(true)
        .withFaceDescriptors();
      if (detections.length === 0) throw new Error("No detectamos un rostro. Mirá a la cámara con buena iluminación.");
      if (detections.length !== 1) throw new Error("Debe aparecer una sola persona frente a la cámara.");
      const descriptor = Array.from(detections[0].descriptor);
      if (!isValidFaceDescriptor(descriptor)) throw new Error("La captura no tuvo calidad suficiente. Intentá de nuevo.");
      await onCapture(descriptor);
      setMessage("Captura procesada. No se envió ni se guardó la imagen.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo procesar el rostro.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-3 rounded-xl border border-line p-4" aria-label="Captura facial local">
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        className={running ? "aspect-video w-full rounded-xl bg-black object-cover" : "hidden"}
        aria-label="Vista previa local de la cámara"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={disabled || busy} onClick={() => running ? stop() : void start()}>
          {running ? "Apagar cámara" : "Abrir cámara"}
        </Button>
        {running && (
          <Button type="button" disabled={disabled || busy} onClick={() => void capture()}>
            {busy ? "Procesando…" : captureLabel}
          </Button>
        )}
      </div>
      {message && <p role="status" className="text-sm text-fog">{message}</p>}
      <p className="text-xs text-fog">La detección y la plantilla se calculan en este dispositivo. Sólo se envía el descriptor numérico necesario para la operación.</p>
    </section>
  );
}
