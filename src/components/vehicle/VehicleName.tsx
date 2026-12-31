/** Texto de `vehicleName` com a placa em fonte mono. */
export function VehicleName({ name }: { name: string }) {
  const at = name.lastIndexOf(" · ");
  const tag = name.slice(at + 3);
  return at < 0 || !/\d/.test(tag) ? name : <>{name.slice(0, at)} · <span className="num whitespace-nowrap">{tag}</span></>;
}
