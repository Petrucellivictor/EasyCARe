import { ActionForm } from "@/components/ui/ActionForm";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { Card, Notice, buttonClass } from "@/components/ui/primitives";
import type { PublicOrder } from "@/lib/walk-in";
import { cancelClaim, claimVehicle, signInToClaim } from "./actions";

/** `down`: não se sabe quem está vendo, ou é alguém da oficina. O cartão não aparece. */
export type ClaimSession = "none" | "mfa" | "ok" | "down";

/** Pedido para levar o veículo para a própria conta. Ter o link não prova quem é: quem confirma é a oficina. */
export function ClaimCard({ token, state, session, workshop }: { token: string; state: NonNullable<PublicOrder["claim"]>; session: Exclude<ClaimSession, "down">; workshop: { name: string; phone: string | null } }) {
  const call = workshop.phone ? <>Se foi engano, ligue para <span className="num">{workshop.phone}</span>.</> : "Se foi engano, fale com a oficina.";
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-[19px] font-bold">Guarde este veículo na sua garagem</h2>
      <div className="mt-2 space-y-3 text-[15px]">
        {state === "pending" ? <><Notice tone="info">Pedido enviado. A oficina vai conferir se é você e confirmar. Você recebe um aviso no EasyCARe.</Notice>
            <ConfirmForm action={cancelClaim.bind(null, token)} label="Desistir do pedido" confirm="Cancelar pedido" question="Cancelar o pedido? Os veículos continuam só no cadastro da oficina." /></>
          : state === "busy" ? <Notice tone="info">Outra conta já pediu este veículo e a oficina ainda não respondeu. {call}</Notice> : (
            <>
              {state === "refused" && <Notice tone="warn">A oficina não confirmou o seu pedido. {call}</Notice>}
              <p className="text-slate-600">Com uma conta grátis, você vê o histórico e acompanha a manutenção. Vão junto todos os veículos que {workshop.name} cadastrou em seu nome, com ordens de serviço, horários, garantias e histórico.</p>
              <p className="text-slate-600">O responsável ou o gerente da oficina vê o nome e o e-mail da sua conta para confirmar que é você. A oficina continua vendo os veículos e o histórico até você retirar o acesso, em Agendamentos.</p>
              {session === "ok" ? <ActionForm action={claimVehicle.bind(null, token)} submitLabel={state === "refused" ? "Pedir de novo" : "Pedir à oficina"} pendingText="Enviando…" variant="secondary" /> : (
                <form action={signInToClaim.bind(null, token)} className="flex flex-wrap gap-2">
                  {session === "mfa" ? <button name="to" value="mfa" className={buttonClass("secondary")}>Confirmar o código para continuar</button> : (
                    <><button name="to" value="signup" className={buttonClass("secondary")}>Criar conta</button><button name="to" value="login" className={buttonClass("ghost")}>Entrar</button></>)}
                </form>
              )}
            </>
          )}
      </div>
    </Card>
  );
}
