# Skill: Segurança de Aplicação

## Conceitos
- **OWASP Top 10:** vulnerabilidades mais comuns em aplicações web.
- **Princípio do menor privilégio:** cada usuário/serviço só acessa o estritamente necessário.
- **Defesa em profundidade:** múltiplas camadas de proteção.

## Padrões
- Validação de entrada sempre no backend.
- Dados financeiros e de veículo tratados como categoria especial: acesso restrito por autorização explícita.

## Regras
- Toda query com dado dinâmico usa *prepared statements* — nunca concatenação de string.
- Toda saída para HTML escapa dado do usuário (evitar XSS).
- Cookies de sessão `HttpOnly`, `Secure` em produção.

## Exemplos

```ts
// Correto
await db.query('SELECT * FROM vehicles WHERE id = $1', [vehicleId]);

// Errado — vulnerável a SQL Injection
await db.query(`SELECT * FROM vehicles WHERE id = '${vehicleId}'`);
```

## Erros Comuns
- Concatenar valores de usuário em queries SQL.
- Confiar no `role` sem checar posse do recurso.
- Mensagens de erro detalhadas expostas ao usuário final em produção.

## Boas Práticas
- `npm audit` regular.
- Nunca logar senha, token ou dado financeiro.

## Checklist de Validação
- [ ] Toda query usa parâmetros?
- [ ] Toda rota que retorna dado de veículo/serviço checa autorização por recurso?
- [ ] Nenhum dado sensível em log?
