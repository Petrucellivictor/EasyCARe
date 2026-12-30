import { MfaForm } from "../../AuthForms";

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em]">Verificação em duas etapas</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">Digite o código exibido no seu aplicativo autenticador.</p>
      <MfaForm next={next} />
    </>
  );
}
