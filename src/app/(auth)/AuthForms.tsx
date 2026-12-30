"use client";
import Link from "next/link";
import { Field, FormError, Input, SubmitButton } from "@/components/ui/form";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { Notice } from "@/components/ui/primitives";
import { requestPasswordReset, signIn, signUp, updatePassword, verifyMfa, type AuthState } from "./actions";

export function SignInForm({ next }: { next?: string }) {
  const { state, pending, props } = useKeepAction<AuthState>(signIn, undefined);
  return (
    <form {...props} className="space-y-4">
      <input type="hidden" name="next" value={next ?? "/app"} />
      <Field label="E-mail" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Senha" htmlFor="password"><Input id="password" name="password" type="password" autoComplete="current-password" required /></Field>
      <div className="text-right text-sm"><Link href="/recuperar-senha" className="text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">Esqueci minha senha</Link></div>
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="w-full" pendingText="Entrando…">Entrar</SubmitButton>
    </form>
  );
}

export function MfaForm({ next }: { next?: string }) {
  const { state, pending, props } = useKeepAction<AuthState>(verifyMfa, undefined);
  return (
    <form {...props} className="space-y-4">
      <input type="hidden" name="next" value={next ?? "/app"} />
      <Field label="Código do autenticador" htmlFor="code"><Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="num text-center text-lg tracking-[0.4em]" required /></Field>
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="w-full" pendingText="Verificando…">Verificar</SubmitButton>
    </form>
  );
}

export function SignUpForm({ next }: { next?: string }) {
  const { state, pending, props } = useKeepAction<AuthState>(signUp, undefined);
  if (state?.ok) return <Notice tone="success">{state.ok}</Notice>;
  return (
    <form {...props} className="space-y-4">
      <input type="hidden" name="next" value={next ?? "/app"} />
      <Field label="Nome completo" htmlFor="full_name"><Input id="full_name" name="full_name" autoComplete="name" required /></Field>
      <Field label="E-mail" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 10 caracteres, com letras e números.">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
      </Field>
      <label className="flex gap-3 text-sm text-slate-700">
        <input type="checkbox" name="accept" className="mt-0.5 size-4 rounded border-slate-300 text-brand-600" required />
        <span>Li e aceito os <Link href="/termos" className="text-brand-700 underline" target="_blank">Termos de Uso</Link> e a <Link href="/privacidade" className="text-brand-700 underline" target="_blank">Política de Privacidade</Link>.</span>
      </label>
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="w-full" pendingText="Criando conta…">Criar conta grátis</SubmitButton>
    </form>
  );
}

export function ResetRequestForm() {
  const { state, pending, props } = useKeepAction<AuthState>(requestPasswordReset, undefined);
  if (state?.ok) return <Notice tone="success">{state.ok}</Notice>;
  return (
    <form {...props} className="space-y-4">
      <Field label="E-mail" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="w-full" pendingText="Enviando…">Enviar link</SubmitButton>
    </form>
  );
}

export function NewPasswordForm() {
  const { state, pending, props } = useKeepAction<AuthState>(updatePassword, undefined);
  return (
    <form {...props} className="space-y-4">
      <Field label="Nova senha" htmlFor="password" hint="Mínimo de 10 caracteres, com letras e números."><Input id="password" name="password" type="password" autoComplete="new-password" required /></Field>
      <Field label="Confirme a nova senha" htmlFor="confirm"><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
      {state?.needsCode && (
        <>
          <Notice tone="info">Por segurança, enviamos um código para o seu e-mail. Digite-o aqui para concluir a troca.</Notice>
          <Field label="Código recebido por e-mail" htmlFor="nonce"><Input id="nonce" name="nonce" inputMode="numeric" autoComplete="one-time-code" maxLength={10} className="num" required /></Field>
        </>
      )}
      <FormError message={state?.error} />
      <SubmitButton pending={pending} className="w-full">Salvar nova senha</SubmitButton>
    </form>
  );
}
