import { Spinner } from '../components/atoms/Spinner';
import { useHealth } from '../hooks/useHealth';

export function HomePage() {
  const { data, isLoading, isError } = useHealth();

  return (
    <main className="mx-auto flex max-w-container flex-col gap-4 p-6">
      <h1 className="text-h1 text-text">EasyCARe</h1>
      <p className="text-body text-text-muted">
        Prontuário digital do veículo — proprietários e oficinas em um só lugar.
      </p>

      <div className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-h3 mb-2">Status da API</h2>
        {isLoading && <Spinner label="Verificando conexão com a API…" />}
        {isError && (
          <p className="text-body text-danger">
            Não foi possível conectar à API. Verifique se o backend está rodando.
          </p>
        )}
        {data && (
          <p className="text-data-highlight font-mono text-success">status: {data.status}</p>
        )}
      </div>
    </main>
  );
}
