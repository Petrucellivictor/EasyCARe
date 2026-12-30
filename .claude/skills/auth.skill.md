> **Atualização 08/12/2026 (DT-006):** a stack agora é Next.js 16 (Server Actions/Route Handlers) + Supabase (Auth com MFA, PostgreSQL com RLS). Referências a Express e JWT próprio abaixo são históricas.

# Skill: Autenticação (JWT + Refresh Token)

## Conceitos
- **Access token (JWT):** curta duração (15 min), header `Authorization: Bearer`, carrega `role` e `id`.
- **Refresh token:** longa duração, cookie `HttpOnly`, usado só para renovar o access token.
- **Autenticação vs. Autorização:** quem é o usuário vs. o que ele pode acessar.

## Padrões
- Login retorna access token no corpo, refresh token via `Set-Cookie`.
- Frontend guarda access token em memória (nunca `localStorage`).
- Ao receber 401, tenta `/auth/refresh` antes de forçar logout.

## Regras
- Toda rota protegida valida o JWT via middleware antes da lógica de negócio.
- `role` do token nunca é confiado sem checagem adicional de propriedade do recurso (ex: proprietário só acessa os próprios veículos, mesmo com `role: vehicle_owner` válido).
- Logout invalida o refresh token no servidor.

## Exemplos

```ts
function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: { code: 'UNAUTHENTICATED' } });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET!) as AuthenticatedUser;
    next();
  } catch {
    res.status(401).json({ error: { code: 'INVALID_TOKEN' } });
  }
}
```

## Erros Comuns
- Guardar access token em `localStorage` (exposto a XSS).
- Confiar só no `role` sem checar posse do recurso.
- Refresh token sem expiração ou sem revogação possível.

## Boas Práticas
- Rate limiting em `/auth/login` e `/auth/register`.
- Mensagens de erro de login genéricas.
- Hash de senha com `bcrypt`, custo ≥ 12.

## Checklist de Validação
- [ ] Access token com expiração curta (≤ 15 min)?
- [ ] Refresh token em cookie `HttpOnly`, `Secure`, `SameSite=Strict`?
- [ ] Toda rota sensível checa posse do recurso, não só autenticação?
- [ ] Logout invalida o refresh token no backend?
