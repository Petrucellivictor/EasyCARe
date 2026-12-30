import { Field, Textarea } from "@/components/ui/form";
import { removeListing } from "@/app/admin/classificados/actions";
import { StableForm } from "./StableForm";

/** Remoção pela moderação, com motivo que o vendedor recebe. */
export function RemoveListingForm({ id, label = "Remover anúncio" }: { id: string; label?: string }) {
  return (
    <StableForm action={removeListing} submitLabel={label} pendingText="Removendo…" variant="danger" hideOnOk>
      <input type="hidden" name="id" value={id} />
      <Field label="Motivo da remoção" htmlFor={`rm-${id}`} hint="O vendedor recebe este texto. Não diga quem denunciou." required><Textarea id={`rm-${id}`} name="reason" required minLength={5} maxLength={1000} /></Field>
    </StableForm>
  );
}
