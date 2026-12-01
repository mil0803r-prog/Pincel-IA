import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Globe2, Inbox, Loader2, Plus, Rocket } from "lucide-react";
import { api, fecha, type PlantillaSitio, type SitioResumen } from "../api";
import { Cabecera, Modal, Vacio, iniciales, useToast } from "../components/ui";

export default function Sitios() {
  const [lista, setLista] = useState<SitioResumen[] | null>(null);
  const [nuevo, setNuevo] = useState(false);

  useEffect(() => { api.sitios().then(setLista).catch(() => setLista([])); }, []);

  return (
    <>
      <Cabecera titulo={<>Sitios</>} subtitulo="Crea landings y tiendas rápidas, con formularios que llegan a tu panel, y publícalas en Cloudflare">
        <button className="btn primary" onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo sitio</button>
      </Cabecera>

      {!lista ? (
        <div className="grid-campanas">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 270 }} />)}</div>
      ) : lista.length === 0 ? (
        <Vacio icono={<Rocket size={26} />} titulo={<>Tu primer <em>sitio</em></>} texto="Elige una plantilla, cambia los textos y las fotos con vista previa en vivo, y publícalo en Cloudflare para que cargue al instante.">
          <button className="btn glow" onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo sitio</button>
        </Vacio>
      ) : (
        <div className="grid-campanas stagger">
          {lista.map((s) => (
            <Link key={s.id} to={`/sitios/${s.id}`} className="glass camp">
              <div className="collage n1">
                {s.portada ? <img src={s.portada} alt="" loading="lazy" /> : <div className="collage-empty"><span>{iniciales(s.nombre)}</span></div>}
                <span className={`badge onimg`}>{s.publicado ? "Publicado en Pincel" : "Borrador"}</span>
              </div>
              <div className="camp-body">
                <div className="stack gap-4 grow">
                  <div className="camp-title" title={s.nombre}>{s.nombre}</div>
                  <span className="subtle small">/{s.slug} · {fecha(s.actualizado)}</span>
                </div>
                {s.envios > 0 && (
                  <span className={`badge ${s.envios_nuevos ? "accent" : ""}`} title="Contactos recibidos"><Inbox size={12} /> {s.envios_nuevos ? `${s.envios_nuevos} nuevos` : s.envios}</span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}

      {nuevo && <NuevoSitio onCerrar={() => setNuevo(false)} />}
    </>
  );
}

function NuevoSitio({ onCerrar }: { onCerrar: () => void }) {
  const [nombre, setNombre] = useState("");
  const [plantillas, setPlantillas] = useState<PlantillaSitio[]>([]);
  const [plantilla, setPlantilla] = useState("landing");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const nav = useNavigate();
  const toast = useToast();

  useEffect(() => { api.plantillasSitio().then(setPlantillas).catch(() => {}); }, []);

  async function crear() {
    setOcupado(true);
    setError("");
    try {
      const s = await api.crearSitio(nombre, plantilla);
      toast("Sitio creado");
      nav(`/sitios/${s.id}`);
      onCerrar();
    } catch (e) {
      setError((e as Error).message);
      setOcupado(false);
    }
  }

  return (
    <Modal
      titulo={<>Nuevo <em>sitio</em></>}
      descripcion="Elige un punto de partida; después cambias todo desde el editor."
      onCerrar={onCerrar}
      ancho={600}
      pie={
        <>
          <button className="btn" onClick={onCerrar}>Cancelar</button>
          <button className="btn glow" disabled={ocupado || !nombre.trim()} onClick={crear}>
            {ocupado ? <Loader2 size={16} className="spin" /> : <Globe2 size={16} />} Crear sitio
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="ns-nombre">Nombre</label>
        <input id="ns-nombre" className="input" autoFocus placeholder="Ej. Crema facial Glow" value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && nombre.trim() && crear()} />
      </div>
      <div className="field">
        <label>Plantilla</label>
        <div className="se-plantillas">
          {plantillas.map((p) => (
            <button key={p.id} type="button" className={`se-plantilla ${plantilla === p.id ? "on" : ""}`} onClick={() => setPlantilla(p.id)}>
              <b>{p.nombre}</b>
              <span className="muted small">{p.descripcion}</span>
            </button>
          ))}
        </div>
      </div>
      {error && <span className="error-text">{error}</span>}
    </Modal>
  );
}
