import { useState } from 'react';
import type { Empresa, ResumenFinanciero } from './types';
import { login, fetchResumen } from './services/api';
import { EmpresaSelector } from './components/EmpresaSelector';
import { formatImporte, nombreMes } from './lib/formatters';

type Screen = 'login' | 'empresas' | 'resumen';

export function App() {
  const [screen, setScreen] = useState<Screen>(
    localStorage.getItem('token') ? 'empresas' : 'login',
  );
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [resumen, setResumen] = useState<ResumenFinanciero | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [resumenError, setResumenError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const now = new Date();
  const ejercicio = now.getFullYear();
  const mes = now.getMonth() + 1;

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoginError(null);
    setLoading(true);
    const form = e.currentTarget;
    const email = (form.elements.namedItem('email') as HTMLInputElement).value;
    const password = (form.elements.namedItem('password') as HTMLInputElement).value;
    try {
      await login(email, password);
      setScreen('empresas');
    } catch {
      setLoginError('Email o contraseña incorrectos');
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectEmpresa(emp: Empresa) {
    setEmpresa(emp);
    setResumenError(null);
    setLoading(true);
    try {
      const data = await fetchResumen(emp.id, ejercicio, mes);
      setResumen(data);
      setScreen('resumen');
    } catch {
      setResumenError('No se pudo cargar el resumen financiero');
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem('token');
    setScreen('login');
    setEmpresa(null);
    setResumen(null);
  }

  if (screen === 'login') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <form
          onSubmit={(e) => { void handleLogin(e); }}
          className="w-full max-w-sm rounded-lg border bg-white p-8 shadow-sm"
        >
          <h1 className="mb-6 text-xl font-bold text-gray-900">Iniciar sesión</h1>
          {loginError && (
            <p className="mb-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{loginError}</p>
          )}
          <label className="mb-1 block text-sm font-medium text-gray-700">Email</label>
          <input
            name="email"
            type="email"
            required
            className="mb-4 w-full rounded border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <label className="mb-1 block text-sm font-medium text-gray-700">Contraseña</label>
          <input
            name="password"
            type="password"
            required
            className="mb-6 w-full rounded border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </div>
    );
  }

  if (screen === 'resumen' && empresa && resumen) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="mx-auto max-w-2xl">
          <div className="mb-6 flex items-center justify-between">
            <button
              onClick={() => setScreen('empresas')}
              className="text-sm text-blue-600 hover:underline"
            >
              ← Volver
            </button>
            <button onClick={handleLogout} className="text-sm text-gray-500 hover:underline">
              Cerrar sesión
            </button>
          </div>
          <h1 className="mb-1 text-xl font-bold text-gray-900">{empresa.nombre}</h1>
          <p className="mb-6 text-sm text-gray-500">
            Resumen {nombreMes(mes)} {ejercicio}
          </p>
          <div className="grid grid-cols-3 gap-4">
            <div className="rounded-lg border bg-white p-4 shadow-sm">
              <p className="text-xs text-gray-500">Ingresos</p>
              <p className="mt-1 text-lg font-semibold text-green-700">
                {formatImporte(resumen.total_ingresos)}
              </p>
            </div>
            <div className="rounded-lg border bg-white p-4 shadow-sm">
              <p className="text-xs text-gray-500">Gastos</p>
              <p className="mt-1 text-lg font-semibold text-red-700">
                {formatImporte(resumen.total_gastos)}
              </p>
            </div>
            <div className="rounded-lg border bg-white p-4 shadow-sm">
              <p className="text-xs text-gray-500">Resultado</p>
              <p className={`mt-1 text-lg font-semibold ${resumen.resultado >= 0 ? 'text-blue-700' : 'text-red-700'}`}>
                {formatImporte(resumen.resultado)}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-bold text-gray-900">Selecciona una empresa</h1>
          <button onClick={handleLogout} className="text-sm text-gray-500 hover:underline">
            Cerrar sesión
          </button>
        </div>
        {resumenError && (
          <p className="mb-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{resumenError}</p>
        )}
        {loading ? (
          <p className="text-sm text-gray-500">Cargando...</p>
        ) : (
          <EmpresaSelector onSelect={(emp) => { void handleSelectEmpresa(emp); }} />
        )}
      </div>
    </div>
  );
}
