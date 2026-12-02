import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, MemoryRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, DEMO } from "./api";

const Router = DEMO ? MemoryRouter : BrowserRouter;
import Layout from "./components/Layout";
import { ToastProvider } from "./components/ui";
import Login from "./pages/Login";
import Inicio from "./pages/Inicio";
import Campanas from "./pages/Campanas";
import Campana from "./pages/Campana";
import Biblioteca from "./pages/Biblioteca";
import Conexiones from "./pages/Conexiones";
import Landings from "./pages/Landings";
import Landing from "./pages/Landing";
import Mercado from "./pages/Mercado";
import Habilidades from "./pages/Habilidades";
import Videos from "./pages/Videos";
import Editor from "./pages/Editor";
import Sitios from "./pages/Sitios";
import Utilidad from "./pages/Utilidad";
import Aliclick from "./pages/Aliclick";
import SitioEditor from "./pages/Sitio";

export default function App() {
  const [sesion, setSesion] = useState<boolean | null>(null);

  useEffect(() => {
    api.sesion().then((s) => setSesion(s.autenticado)).catch(() => setSesion(false));
    const salir = () => setSesion(false);
    window.addEventListener("pincel:salir", salir);
    return () => window.removeEventListener("pincel:salir", salir);
  }, []);

  const cerrar = useCallback(async () => {
    await api.logout().catch(() => {});
    setSesion(false);
  }, []);

  if (sesion === null) {
    return (
      <div className="loading">
        <Loader2 className="spin" size={26} />
      </div>
    );
  }

  return (
    <ToastProvider>
      {!sesion ? (
        <Login onEntrar={() => setSesion(true)} />
      ) : (
        <Router>
          <Routes>
            <Route path="video/:id" element={<Editor />} />
            <Route path="sitios/:id" element={<SitioEditor />} />
            <Route element={<Layout onSalir={cerrar} />}>
              <Route index element={<Inicio />} />
              <Route path="campanas" element={<Campanas />} />
              <Route path="campanas/:id" element={<Campana />} />
              <Route path="biblioteca" element={<Biblioteca />} />
              <Route path="conexiones" element={<Conexiones />} />
              <Route path="landing" element={<Landings />} />
              <Route path="landing/:id" element={<Landing />} />
              <Route path="mercado" element={<Mercado />} />
              <Route path="habilidades" element={<Habilidades />} />
              <Route path="video" element={<Videos />} />
              <Route path="sitios" element={<Sitios />} />
              <Route path="utilidad" element={<Utilidad />} />
              <Route path="aliclick" element={<Aliclick />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Router>
      )}
    </ToastProvider>
  );
}
