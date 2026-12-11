import { useEffect, useRef, useState } from "react";
import { http, type EquipmentScan, type Room } from "../api";
import { decodeQr, decodeQrFile } from "../qrDecode";
import { Alert, Badge, Button, Field, Input, Modal, Select, Textarea } from "../ui";
import { FormBody, useAction } from "./common";

export const EQUIPMENT_CATEGORIES = { machine: "Máquina", bench: "Banco", barbell: "Barra", dumbbell: "Mancuerna", pulley: "Polea", accessory: "Accesorio", other: "Otro" };

/** Cámara trasera + lectura continua. Llama a `onCode` una sola vez con el primer QR legible. */
function CameraScanner({ onCode, onUnavailable }: { onCode: (text: string) => void; onUnavailable: (reason: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const handlers = useRef({ onCode, onUnavailable });
  handlers.current = { onCode, onUnavailable };
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        const el = video.current!;
        el.srcObject = stream;
        await el.play();
        const tick = async () => {
          if (stopped) return;
          const text = await decodeQr(el).catch(() => null);
          if (text) { handlers.current.onCode(text); return; }
          timer = window.setTimeout(tick, 200);
        };
        tick();
      } catch (e) {
        const denied = (e as DOMException).name === "NotAllowedError";
        handlers.current.onUnavailable(denied ? "No has dado permiso a la cámara." : "No se pudo abrir la cámara.");
      }
    })();
    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <video ref={video} className="qr-video" muted playsInline aria-label="Cámara para escanear el QR de la máquina" />;
}

const lowConfidence = (scan: EquipmentScan, field: string) => scan.confidence[field] === "low" || !scan.confidence[field];

function Review({ scan, rooms, onBack, onDone, onClose }: {
  scan: EquipmentScan; rooms: Room[]; onBack: () => void; onDone: () => void; onClose: () => void;
}) {
  const [f, setF] = useState({
    name: scan.name, brand: scan.brand ?? "", category: scan.category, room_id: "",
    serial_number: scan.serial_number ?? "", info_url: scan.info_url ?? "", notes: scan.notes ?? "",
  });
  const { run, busy, error } = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const check = (field: string) => lowConfidence(scan, field) && <Badge tone="warning">Revísalo</Badge>;
  const save = async () => {
    const body = {
      name: f.name.trim(), category: f.category, room_id: f.room_id || null, brand: f.brand.trim() || null,
      serial_number: f.serial_number.trim() || null, info_url: f.info_url.trim() || null, notes: f.notes.trim() || null,
    };
    if (await run(() => http.post("/equipment", body))) { onDone(); onClose(); }
  };
  return (
    <FormBody busy={busy} error={error} submitLabel="Sí, es correcto: guardar" onSubmit={save}>
      <Alert tone="info">
        <span>
          Hemos detectado: <strong>{f.brand ? `${f.brand} · ` : ""}{f.name}</strong>. ¿Es correcto? Si algo está mal, corrígelo aquí antes de guardar.
        </span>
      </Alert>
      {scan.already_registered && <Alert tone="warning">Ya tienes una máquina guardada con este mismo enlace. Si la guardas, quedará duplicada.</Alert>}
      {scan.warnings.map((w) => <Alert key={w} tone="warning">{w}</Alert>)}
      <Field label="Nombre"><Input required maxLength={150} value={f.name} onChange={set("name")} />{check("name")}</Field>
      <Field label="Marca"><Input maxLength={80} value={f.brand} onChange={set("brand")} placeholder="Sin marca" />{check("brand")}</Field>
      <Field label="Tipo"><Select value={f.category} onChange={set("category")}>
        {Object.entries(EQUIPMENT_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Select>{check("category")}</Field>
      <Field label="Sala"><Select value={f.room_id} onChange={set("room_id")}>
        <option value="">Sin asignar</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </Select></Field>
      <Field label="Número de serie"><Input maxLength={80} value={f.serial_number} onChange={set("serial_number")} placeholder="Opcional" /></Field>
      <Field label="Enlace del fabricante (vídeos e instrucciones)"><Input type="url" maxLength={500} value={f.info_url} onChange={set("info_url")} placeholder="https://…" /></Field>
      <Field label="Notas"><Textarea rows={2} maxLength={2000} value={f.notes} onChange={set("notes")} /></Field>
      <Button variant="ghost" onClick={onBack}>No es esta máquina: volver a escanear</Button>
    </FormBody>
  );
}

/** Alta de una máquina escaneando su QR (cámara, foto o enlace pegado) y revisando la ficha propuesta. */
export function EquipmentQrScanModal({ rooms, onDone, onClose }: { rooms: Room[]; onDone: () => void; onClose: () => void }) {
  const [scan, setScan] = useState<EquipmentScan | null>(null);
  const [camera, setCamera] = useState(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia);
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const { run, busy, error, clear } = useAction();
  const analyzing = useRef(false);

  const analyze = async (content: string) => {
    if (analyzing.current || !content.trim()) return;
    analyzing.current = true;
    setCamera(false);
    await run(async () => setScan(await http.post<EquipmentScan>("/equipment/scan", { content: content.trim() })));
    analyzing.current = false;
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    clear();
    const text = await decodeQrFile(file).catch(() => null);
    if (text) await analyze(text);
    else await run(async () => { throw new Error("No se ha encontrado ningún QR en la imagen. Prueba con una foto más cercana y nítida."); });
  };
  const back = () => { setScan(null); setLink(""); clear(); setCameraNote(null); setCamera(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia); };

  return (
    <Modal title={scan ? "Revisa la máquina" : "Añadir máquina escaneando su QR"} onClose={onClose}>
      {scan ? <Review scan={scan} rooms={rooms} onBack={back} onDone={onDone} onClose={onClose} /> : (
        <div className="stack">
          <p className="muted">Apunta la cámara al QR del fabricante que lleva la máquina: rellenaremos la ficha y podrás corregirla antes de guardar.</p>
          {camera && <CameraScanner onCode={analyze} onUnavailable={(why) => { setCamera(false); setCameraNote(why); }} />}
          {cameraNote && <Alert tone="info">{cameraNote} Puedes subir una foto del QR o pegar su enlace.</Alert>}
          {busy && <p className="muted" role="status">Analizando la máquina…</p>}
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label="Foto o captura del QR">
            <Input type="file" accept="image/*" capture="environment" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </Field>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void analyze(link); }}>
            <Field label="O pega el enlace del QR">
              <Input type="text" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.fabricante.com/maquina…" />
            </Field>
            <Button type="submit" disabled={busy || !link.trim()}>Analizar enlace</Button>
          </form>
        </div>
      )}
    </Modal>
  );
}
